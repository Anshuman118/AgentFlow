import os
import tempfile
import unittest
from unittest.mock import patch

import ledger
import providers


class Providers(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, AGENTFLOW_HOME=tmp, GITHUB_REPO="demo/test",
            GITHUB_TOKEN="test", GOOGLE_CLIENT_ID="test", GOOGLE_CLIENT_SECRET="test",
            GOOGLE_REFRESH_TOKEN="test", OLLAMA_MODEL="test"))
        ledger.setup()
        self.post = self.enterContext(patch("providers.httpx.post"))
        self.post.return_value.raise_for_status.return_value.json.return_value = {
            "number": 42, "access_token": "fake", "id": "sent"}

    def create(self, dest="demo/test", approve=True):
        p = ledger.Proposal(kind="email" if "@" in dest else "task", destination=dest,
                            title="Sample", body="Body", request_key="example")
        rid = ledger.propose(p)["id"]
        if approve:
            ledger.decide(rid, ledger.Decision(action="approve"))
        return rid, ledger.Draft(**p.model_dump(exclude={"request_key"}))

    def test_github_once(self):
        rid, item = self.create()
        self.assertIn("42", providers.deliver(rid, item)["status"])
        with self.assertRaises(ledger.Conflict):
            providers.deliver(rid, item)
        self.post.assert_called_once()

    def test_gmail(self):
        rid, item = self.create("demo@example.org")
        self.assertIn("sent", providers.deliver(rid, item)["status"])
        self.assertEqual(self.post.call_count, 2)
        self.assertIn("raw", self.post.call_args.kwargs["json"])

    def test_wrong_project(self):
        with self.assertRaises(ledger.Conflict):
            providers.deliver(*self.create("demo/elsewhere"))
        self.post.assert_not_called()

    def test_pending_and_modified(self):
        rid, item = self.create(approve=False)
        with self.assertRaises(ledger.Conflict):
            providers.deliver(rid, item)
        ledger.decide(rid, ledger.Decision(action="approve"))
        with self.assertRaises(ledger.Conflict):
            providers.deliver(rid, item.model_copy(update={"body":"Changed"}))
        self.post.assert_not_called()

    def test_ambiguous_delivery(self):
        args = self.create()
        self.post.side_effect = TimeoutError()
        self.assertIn("Unconfirmed", providers.deliver(*args)["status"])
        with self.assertRaises(ledger.Conflict):
            providers.deliver(*args)
        self.post.assert_called_once()

    def test_ollama(self):
        self.post.return_value.raise_for_status.return_value.json.return_value = {
            "message":{"content":'{"title":"Sample","body":"Content"}'}}
        result = providers.generate(providers.Brief(kind="task", destination="demo/test", prompt="Write"))
        self.assertEqual(result["status"], "pending")
        self.assertIsNone(ledger.output(result["id"]))
