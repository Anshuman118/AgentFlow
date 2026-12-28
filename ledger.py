"""Durable requests. Human decisions and local effects share one transaction."""
import json
import os
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

TTL = 30 * 60


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["email", "task"]
    destination: str = Field(min_length=1, max_length=180)
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=5000)

    @field_validator("title", "destination")
    @classmethod
    def single_line(cls, value):
        if any(ord(c) < 32 for c in value):
            raise ValueError("Use a single line.")
        return value

    @field_validator("destination")
    @classmethod
    def check_destination(cls, value, info):
        if info.data.get("kind") == "email":
            if not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+", value):
                raise ValueError("Provide one recipient email address.")
        return value


class Proposal(Draft):
    request_key: str = Field(min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9_.:-]+$")


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    action: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)
    edited: Draft | None = None


class Conflict(Exception):
    pass


def timestamp():
    return int(time.time())


@contextmanager
def transaction():
    folder = Path(os.getenv("AGENTFLOW_HOME", str(Path.home() / ".agentflow"))).expanduser()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(folder / "review.db", timeout=8, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def setup():
    with transaction() as db:
        db.execute("CREATE TABLE IF NOT EXISTS deliveries(request_id TEXT PRIMARY KEY REFERENCES outputs(request_id), status TEXT NOT NULL)")
        db.execute("""CREATE TABLE IF NOT EXISTS requests(
          id TEXT PRIMARY KEY, request_key TEXT UNIQUE NOT NULL, original TEXT NOT NULL,
          created INTEGER NOT NULL, expires INTEGER NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','expired')),
          note TEXT NOT NULL DEFAULT '')""")
        db.execute("""CREATE TABLE IF NOT EXISTS events(
          seq INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id),
          at INTEGER NOT NULL, actor TEXT NOT NULL, event TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS outputs(
          request_id TEXT PRIMARY KEY REFERENCES requests(id),
          payload TEXT NOT NULL, created INTEGER NOT NULL)""")


def log(db, rid, actor, event):
    db.execute("INSERT INTO events(request_id,at,actor,event) VALUES(?,?,?,?)",
               (rid, timestamp(), actor, event))


def expire(db):
    for row in db.execute("SELECT id FROM requests WHERE status='pending' AND expires<=?",
                          (timestamp(),)).fetchall():
        db.execute("UPDATE requests SET status='expired' WHERE id=?", (row["id"],))
        log(db, row["id"], "system", "expired")


def summary(row):
    return {k: row[k] for k in ("id", "created", "expires", "status", "note")}


def propose(item: Proposal):
    payload = item.model_dump_json(exclude={"request_key"})
    with transaction() as db:
        expire(db)
        row = db.execute("SELECT * FROM requests WHERE request_key=?", (item.request_key,)).fetchone()
        if row:
            if row["original"] != payload:
                raise Conflict("This request key already belongs to a different proposal.")
            return summary(row)
        rid, now = uuid.uuid4().hex, timestamp()
        db.execute("INSERT INTO requests VALUES(?,?,?,?,?,'pending','')",
                   (rid, item.request_key, payload, now, now + TTL))
        log(db, rid, "MCP client", "proposed")
        return summary(db.execute("SELECT * FROM requests WHERE id=?", (rid,)).fetchone())


def status(rid):
    with transaction() as db:
        expire(db)
        row = db.execute("SELECT * FROM requests WHERE id=?", (rid,)).fetchone()
        if not row:
            raise KeyError("Unknown request")
        return summary(row)


def decide(rid, choice: Decision):
    with transaction() as db:
        expire(db)
        row = db.execute("SELECT * FROM requests WHERE id=?", (rid,)).fetchone()
        if not row:
            raise KeyError("Unknown request")
        if row["status"] == "pending":
            draft = Draft.model_validate_json(row["original"])
            if choice.edited and (choice.edited.kind != draft.kind or choice.action != "approve"):
                raise Conflict("Only approvals can edit fields. Action type is fixed.")
            result = "approved" if choice.action == "approve" else "rejected"
            db.execute("UPDATE requests SET status=?,note=? WHERE id=?", (result, choice.note, rid))
            if choice.edited and choice.edited != draft:
                log(db, rid, "reviewer", "edited")
            log(db, rid, "reviewer", result)
            if result == "approved":
                final = choice.edited or draft
                db.execute("INSERT INTO outputs VALUES(?,?,?)",
                           (rid, final.model_dump_json(), timestamp()))
                log(db, rid, "local worker", "draft saved" if draft.kind == "email" else "task created")
            return {"id": rid, "status": result}
    # Commit any expiry event even when this decision is too late.
    raise Conflict("This request has already been resolved or expired.")


def dashboard():
    with transaction() as db:
        expire(db)
        rows = db.execute("""SELECT r.*, o.payload FROM requests r
          LEFT JOIN outputs o ON r.id=o.request_id ORDER BY r.rowid DESC""")
        return {"requests": [dict(summary(r), original=json.loads(r["original"]),
                                  output=json.loads(r["payload"]) if r["payload"] else None)
                             for r in rows],
                "events": [dict(r) for r in db.execute("SELECT * FROM events ORDER BY seq DESC")]}


def output(rid):
    with transaction() as db:
        row = db.execute("SELECT payload FROM outputs WHERE request_id=?", (rid,)).fetchone()
        return Draft.model_validate_json(row["payload"]) if row else None
