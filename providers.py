"""Only the authenticated review service imports these adapters."""
import base64
import os
import re
from typing import Literal
from email.message import EmailMessage
from email.policy import SMTP
from uuid import uuid4

import httpx
from pydantic import BaseModel, Field

import ledger


class Brief(BaseModel):
    kind: Literal["task", "email"]
    destination: str = Field(min_length=1, max_length=180)
    prompt: str = Field(min_length=1, max_length=3000)


class Copy(BaseModel):
    title: str
    body: str


def generate(brief):
    result = httpx.post("http://127.0.0.1:11434/api/chat", timeout=120,
        json={"model": os.environ["OLLAMA_MODEL"], "stream": False,
              "format": Copy.model_json_schema(),
              "messages": [{"role": "system", "content": f"Draft a {brief.kind}. Return JSON with title and body."},
                           {"role": "user", "content": brief.prompt}]})
    copy = Copy.model_validate_json(result.raise_for_status().json()["message"]["content"])
    return ledger.propose(ledger.Proposal(kind=brief.kind, destination=brief.destination,
        request_key=uuid4().hex, **copy.model_dump()))


def allowed(item):
    if item.kind == "task":
        return bool(os.getenv("GITHUB_TOKEN") and item.destination == os.getenv("GITHUB_REPO")
                    and re.fullmatch(r"[\w-]+/[\w.-]+", item.destination, re.ASCII)
                    and item.destination.split("/")[1] not in (".", ".."))
    return all(os.getenv(k) for k in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN")) and bool(
        re.fullmatch(r"[a-zA-Z0-9_+.-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", item.destination))


def send(item):
    if item.kind == "task":
        response = httpx.post(f"https://api.github.com/repos/{item.destination}/issues",
            headers={"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"]},
            json={"title": item.title, "body": item.body}, timeout=20)
        return str(response.raise_for_status().json()["number"])
    token = httpx.post("https://oauth2.googleapis.com/token", timeout=15, data={
        "client_id": os.environ["GOOGLE_CLIENT_ID"], "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
        "refresh_token": os.environ["GOOGLE_REFRESH_TOKEN"], "grant_type": "refresh_token"
    }).raise_for_status().json()["access_token"]
    msg = EmailMessage(policy=SMTP)
    msg["To"], msg["Subject"] = item.destination, item.title
    msg.set_content(item.body)
    response = httpx.post("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        headers={"Authorization": "Bearer " + token}, timeout=20,
        json={"raw": base64.urlsafe_b64encode(msg.as_bytes()).decode()})
    return response.raise_for_status().json()["id"]


def deliver(rid, snapshot):
    item = ledger.output(rid)
    if not item or item != snapshot or not allowed(item):
        raise ledger.Conflict("Check provider configuration and approved output.")
    # Claim once before any network call. Never replay even after a crash.
    with ledger.transaction() as db:
        if not db.execute("INSERT OR IGNORE INTO deliveries VALUES(?,?)",
                          (rid, "Started · check provider before retrying elsewhere")).rowcount:
            raise ledger.Conflict("Delivery already attempted.")
        ledger.log(db, rid, "reviewer", "delivery confirmed")
    try:
        status = "Delivered · " + send(item)
    except Exception:
        status = "Unconfirmed · check provider manually"
    with ledger.transaction() as db:
        db.execute("UPDATE deliveries SET status=? WHERE request_id=?", (status, rid))
        ledger.log(db, rid, "provider", status)
    return {"status": status}
