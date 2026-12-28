# AgentFlow

A local human approval queue for Model Context Protocol (MCP) clients. An agent can propose a new email draft or task. You inspect the exact content, optionally edit it, then approve or reject it. Only approved items become downloadable outputs.

## Quick start on macOS

Unzip the folder, open it in VS Code, then open Terminal → New Terminal. Run the following command from the folder containing this README.

```bash
bash start.command
```

The launcher uses uv to find or install Python 3.12 and creates a local virtual environment. If uv is missing, it uses your existing python3 to install uv in .bootstrap. The first run requires an internet connection. No AI key, email login or subscription is needed for the demo.

Keep Terminal running. The browser should open automatically. Otherwise open the private link printed there. Stop with Control+C. If port 8787 is occupied, use `AGENTFLOW_PORT=8790 bash start.command`. A restart creates a fresh reviewer link.

With an existing Python 3.12 installation you can also run these commands directly.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py
```

## A two-minute demo

1. Click **Run demo**. A real MCP client starts the server over stdio, performs the handshake and submits three proposals with sample content. The sample text is scripted.
2. Edit the internship follow-up subject. Approve it. Open **Outputs** and compare the original proposal with the approved version. Download the .eml draft.
3. Reject the campus map email with a reason. Approve the Campus Roam task.
4. Open **Audit log**. Follow the request IDs and show why only two outputs exist. Restart the dashboard to demonstrate persistence.

## Connect an MCP client

Run the launcher once and keep the dashboard open. In another terminal, run the following command from this folder to print a configuration using your actual paths.

```bash
.venv/bin/python client_config.py
```

For clients using the mcpServers format, merge the agentflow entry into the existing configuration. For clients with a command form, enter the printed command and argument separately. Use the same local account and data directory as the dashboard. Never give a client the reviewer URL. The MCP server starts automatically when the client connects. The demo also works independently via `.venv/bin/python demo.py`.

Try asking your connected assistant to do the following.

> Use AgentFlow to propose a task in Campus Roam called Test movement. Include a keyboard test and a mobile test. Use request key campus-movement-01. Give me the request ID and wait for my review.

After reviewing the request, ask the client to check its status by ID. Model access and billing depend on the client you choose.

| MCP tool | Arguments | Effect |
| --- | --- | --- |
| propose_email | recipient, subject, body, request_key | Queue one email draft |
| propose_task | project, title, description, request_key | Queue one local task |
| request_status | request_id | Return status, timestamps and reviewer note |

## How it works

```mermaid
flowchart TD
    A[MCP client] -->|stdio| B[server.py]
    B -->|Propose or check| C[(SQLite)]
    D[Reviewer dashboard] -->|Authenticated HTTP| E[app.py]
    E -->|Read or decide| C
    C --> F{Decision}
    F -->|Approve| G[Local draft or task]
    F -->|Reject or expire| H[History only]
```

- **Separate interfaces.** The MCP tool list contains no approval function. The FastAPI dashboard binds to 127.0.0.1 and checks a random session token. The browser keeps it in session storage. The dashboard polls every three seconds.
- **Retries.** Repeating a request key with the same payload returns the existing request. A changed payload with that key fails. Use a fresh key for a new intent.
- **Atomic decisions.** A SQLite immediate transaction serializes reviewers. A unique output key prevents duplicate effects. The decision, audit entries and local output commit together. This guarantee covers local database writes only.
- **Expiration.** Requests expire after 30 minutes. Reads and decisions enforce the deadline without a background scheduler. Rejected and expired requests produce no outputs.
- **Review history.** Original and approved payloads remain separate. Reviewer notes are visible to the requesting client. Treat agent and reviewer text as untrusted data.

## Scope and privacy

The local edition is designed for one reviewer. The approval boundary assumes the agent only has the MCP tools. A process with unrestricted access to the same OS account, database, shell or browser can bypass it. The audit log is editable by anyone with database access.

The database is stored at `~/.agentflow/review.db` in plain text. Use synthetic data for demos and keep the reviewer URL out of screenshots, chats and commits. To isolate a new demo, run `AGENTFLOW_HOME="$(mktemp -d)" bash start.command`. If you use a custom directory, set the same environment variable for a separately launched MCP client.

## Tests and extensions

Run `bash start.command --test` or `.venv/bin/python -m unittest discover -s tests -v`. Tests use temporary databases. The included GitHub Actions workflow runs the suite and checks JavaScript syntax on pushes and pull requests.


Built with Python, the [official MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk), FastAPI, SQLite and vanilla JavaScript.

## Optional local integrations

After the first launch, stop the server. Run the commands you need from the project directory and restart with `bash start.command`. Settings stay in the ignored .env file. Keep this file and Google credentials private.

- **Ollama** — Start Ollama and install a model that supports structured output. Run `.venv/bin/python connect.py ollama` and enter its exact name from `ollama list`. Choose **Draft with Ollama**. The model generates a title and body. You select the destination.
- **GitHub Issues** — Enable Issues on a repository you control. Give a fine-grained token Issues read/write access for just that repository. Run `.venv/bin/python connect.py github`. Enter owner/repository and the token locally. The task project must match exactly.
- **Gmail** — Enable Gmail API in Google Cloud, configure consent and add your test account. Download a Desktop OAuth client JSON outside this folder. Run `.venv/bin/python connect.py gmail ~/Downloads/client_secret.json` using its actual path. Complete Google consent in the browser. This requests send access only.

Approve to save a local output. Open **Outputs**, check the exact recipient or repository and content, then confirm separately to send or post. Delivery attempts are recorded before network access. Timeouts or a crashed process block automatic retries. Check Gmail Sent or GitHub before taking any further action. Revoke permissions in the provider account when finished.

## Docker

Start the local review dashboard with a persistent SQLite volume and demo client.

```bash
export REVIEW_TOKEN=$(openssl rand -hex 32)
echo "http://127.0.0.1:8787/#$REVIEW_TOKEN"
docker compose up --build
```

Open the private URL printed above. Compose passes only the reviewer token. Use the native launcher for local account integrations and stdio clients.

## Hosted edition

The private deployment accepts ChatGPT MCP proposals and stores them separately from local data. The cloud folder contains the review handler, SQL schema, dashboard sources and a Node 24 verification harness. The hosting platform supplies the authenticated user header, routing, React shell and database binding. Never trust that header directly from the public internet. Local credentials do not configure hosted delivery.

Run `cd cloud && npm install --ignore-scripts && node verify.mjs` to exercise the handler against in-memory SQLite. The test covers user isolation, origin checks and approval. The hosted wrapper is platform-specific.
