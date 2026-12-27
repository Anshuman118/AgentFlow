"""A deterministic MCP client. No model or email credentials required."""
import asyncio
import os
import sys
from pathlib import Path
from uuid import uuid4
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parent


def transport():
    env = {k: os.environ[k] for k in ("HOME", "AGENTFLOW_HOME", "USERPROFILE") if k in os.environ}
    return stdio_client(StdioServerParameters(command=sys.executable,
                        args=[str(ROOT / "server.py")], env=env))


async def run_demo():
    batch = uuid4().hex
    samples = [
        ("propose_task", dict(project="Campus Roam", title="Check the Faith Centre route",
            description="Walk from Sanchi Street to the pavilion. Verify the gate collision, camera clearance and keyboard controls.")),
        ("propose_email", dict(recipient="team@example.org", subject="Campus map updates",
            body="Hi team,\n\nThe new campus map is ready for review. Could you check the shop labels and the route to the main gate?\n\nThanks,\nAnshuman")),
        ("propose_email", dict(recipient="recruiting@example.org", subject="Following up on my internship application",
            body="Hi Priya,\n\nThank you for speaking with me about the software engineering internship. I’ve put together a demo of AgentFlow to show how an MCP client can request a human review before taking an action.\n\nWould you be available for a short walkthrough next week?\n\nBest,\nAnshuman Verma"))
    ]
    ids = []
    async with transport() as (read, write):
        async with ClientSession(read, write) as client:
            await client.initialize()
            for i, (name, args) in enumerate(samples):
                result = await client.call_tool(name, dict(args, request_key=f"{batch}-{i}"))
                if result.isError:
                    raise RuntimeError("Could not submit demo request")
                ids.append(result.structuredContent["id"])
    return ids


if __name__ == "__main__":
    print(asyncio.run(run_demo()))
