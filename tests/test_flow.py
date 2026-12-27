import asyncio
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from email import message_from_bytes
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

import ledger
from demo import transport

sample = dict(kind="email", destination="reader@example.org", title="Interview",
              body="Original body", request_key="demo-1")


class Flow(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, AGENTFLOW_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        ledger.setup()
        self.item = ledger.Proposal(**sample)

    def test_retry(self):
        a = ledger.propose(self.item)
        self.assertEqual(a, ledger.propose(self.item))
        with self.assertRaises(ledger.Conflict):
            ledger.propose(self.item.model_copy(update={"body": "Changed"}))
        self.assertEqual(len(ledger.dashboard()["events"]), 1)

    def test_rejection(self):
        rid = ledger.propose(self.item)["id"]
        ledger.decide(rid, ledger.Decision(action="reject", note="Revise"))
        self.assertEqual(ledger.status(rid)["note"], "Revise")
        self.assertIsNone(ledger.output(rid))
        with self.assertRaises(ledger.Conflict):
            ledger.decide(rid, ledger.Decision(action="approve"))

    def test_concurrency(self):
        rid = ledger.propose(self.item)["id"]
        def approve(_):
            try:
                ledger.decide(rid, ledger.Decision(action="approve"))
                return True
            except ledger.Conflict:
                return False
        with ThreadPoolExecutor(max_workers=6) as pool:
            self.assertEqual(sum(pool.map(approve, range(10))), 1)
        self.assertEqual(len(ledger.dashboard()["events"]), 3)

    def test_expiration(self):
        row = ledger.propose(self.item)
        with patch("ledger.timestamp", return_value=row["expires"]):
            with self.assertRaises(ledger.Conflict):
                ledger.decide(row["id"], ledger.Decision(action="approve"))
        self.assertEqual(ledger.status(row["id"])["status"], "expired")
        self.assertIsNone(ledger.output(row["id"]))

    def test_bad_input(self):
        for field, bad in (("title", "Hi\nBcc: other"), ("kind", "shell"),
                           ("body", " "), ("destination", "a@b.com,c@d.com")):
            with self.assertRaises(ValidationError):
                ledger.Proposal(**{**sample, field: bad})

    def test_reviewer_boundary(self):
        import app
        with TestClient(app.app, base_url=app.ORIGIN) as http:
            rid = ledger.propose(self.item)["id"]
            path = f"/api/requests/{rid}"
            export = f"/api/outputs/{rid}"
            self.assertEqual(http.get("/api/state").status_code, 401)
            self.assertEqual(http.post(path, json={"action": "approve"}).status_code, 401)
            http.headers["Authorization"] = f"Bearer {app.TOKEN}"
            self.assertEqual(http.get(export).status_code, 404)
            self.assertEqual(http.post(path, headers={"Origin": "https://example.org"},
                                       json={"action": "approve"}).status_code, 403)
            edited = self.item.model_dump(exclude={"request_key"})
            edited["title"] = "Reviewed"
            self.assertEqual(http.post(path, json={"action": "approve", "edited": edited}).status_code, 200)
            self.assertEqual(message_from_bytes(http.get(export).content)["Subject"], "Reviewed")
            self.assertEqual(ledger.dashboard()["requests"][0]["original"]["title"], "Interview")
            self.assertEqual(http.post(path, json={"action": "approve"}).status_code, 409)

    def test_real_stdio(self):
        from mcp import ClientSession
        async def scenario():
            async with transport() as (reader, writer):
                async with ClientSession(reader, writer) as client:
                    await client.initialize()
                    tools = await client.list_tools()
                    self.assertEqual({t.name for t in tools.tools},
                                     {"propose_email", "propose_task", "request_status"})
                    resp = await client.call_tool("propose_task", dict(project="Demo", title="Test",
                                                  description="Check me", request_key="test-42"))
                    rid = resp.structuredContent["id"]
                    self.assertIsNone(ledger.output(rid))
                    ledger.decide(rid, ledger.Decision(action="approve"))
                    response = await client.call_tool("request_status", {"request_id": rid})
                    self.assertEqual(response.structuredContent["status"], "approved")
                    self.assertEqual(ledger.output(rid).body, "Check me")
        asyncio.run(scenario())
