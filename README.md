# AgentFlow

[Try the interactive demo](https://anshuman118.github.io/AgentFlow/) · Sample requests only. No account or API key required.

A human approval dashboard for AI agents. An MCP client proposes an email, task or calendar hold. A person can edit, approve, reject or delegate the request. Sending an email, posting an issue and creating a calendar event each take a separate owner confirmation.

[Deploy the full dashboard on Vercel with Supabase](deploy/README.md)

## Try the full dashboard

Use Node 24 in a terminal at the repository root.

```bash
cd cloud
npm install --ignore-scripts
node verify.mjs
node preview.mjs
```

Open [the local preview](http://127.0.0.1:8894). Choose **Inbox → Draft a sample reply** or **Try an example → Create draft**. Select **Queue for review**, edit the request, approve it and open **Outputs**. Try a calendar hold to download an ICS file. The preview uses an in-memory database and a single development identity. Restarting clears it. Keep it on loopback and use sample data. Production runs on an authenticated Worker with persistent D1 storage.

| Feature | Behavior |
| --- | --- |
| Draft assistant | Gemini with your own key, on-device AI on compatible browsers, or a labelled template fallback. Chat context lasts for the tab session. |
| Personalization | Stores a name, tone, signature and background per account. Reset in Personalize. |
| Inbox | Searches up to five messages per scan. Creates a pending reply per new sender message. Skips obvious no-reply addresses. Never auto-sends. |
| Calendar | Holds 30 minutes on the primary calendar after a conflict check. No guests. Download ICS without credentials. |
| GitHub | Posts issues only to the selected repository after approval and confirmation. |
| Team | Assign viewer or reviewer permission on one pending item. Site membership is managed separately. Delivery stays owner-only. |
| Scheduling | One-time, hourly, daily and weekly proposals or inbox scans. Open dashboards check every 15 seconds. For closed tabs, invoke the authenticated MCP tool `run_due` from a scheduler. Missed intervals coalesce. |
| Alerts | Three-second polling and optional Web Push to one device per account. No draft content is sent in the notification. |
| Insights | Shows decisions, expirations, confirmed deliveries and seven days of activity. Includes sample requests. |

### Hosted configuration

The Worker handler in `cloud/worker/reviews.ts` expects a trusted proxy that removes untrusted identity headers, authenticates visitors and supplies the site-scoped ID and verified email. Mount it at /api/* and /mcp. Bind DB to D1 and apply both migrations in order. Keep the shell, script, stylesheet, manifest and service worker on the same HTTPS origin. The production hosting wrapper and its access policy are platform-managed.

- Set VAULT_KEY to a secret base64-encoded random 32-byte key. Keep it stable. Per-account credentials are encrypted with AES-GCM. Review content and preferences are stored in the database as plaintext.
- Set PUSH_SIGNER to a secret P-256 private JWK. Use **Alerts** to register a supported device and request a test. Device permissions and browser support are required.
- Enable Gmail and Calendar APIs in Google Cloud. Configure a Web OAuth client with the exact callback shown in **Connections**. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the host for a shared client, or supply your own in the private dashboard. The consent flow requests Gmail read/send and owned calendar event permissions.
- Connect GitHub with a fine-grained Issues write token for one repository. For cloud AI, provide a Gemini API key and model ID. Gemini receives profile preferences, prompt context and scanned subject lines and snippets when enabled. Never commit provider credentials.
- A failed or uncertain delivery locks retries. Check the destination before acting again. Approval lasts as a saved output. Pending requests expire after 30 minutes.

### Hosted MCP tools

`propose_email`, `propose_task`, `propose_event`, `request_status` and `run_due`. There is no MCP tool to approve or deliver. Use UTC ISO timestamps with Z for events. Request keys prevent duplicate proposals.

## Python edition

The standalone Python server below is a smaller local alternative with stdio MCP, SQLite and an optional Ollama connector. It has its own queue and supports emails and tasks.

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

