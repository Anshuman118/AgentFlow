"""Local provider setup. Never pass secrets as command line arguments."""
import base64
import hashlib
import json
import os
import secrets
import sys
import webbrowser
from getpass import getpass
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import httpx
from dotenv import set_key


def gmail(path):
    app = json.loads(Path(path).read_text())["installed"]
    verifier, state = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    codes = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            query = parse_qs(urlparse(self.path).query)
            if query.get("state") != [state] or not query.get("code"):
                self.send_error(400)
                return
            codes.append(query["code"][0])
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"Return to Terminal to check setup.")

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        redirect = f"http://127.0.0.1:{server.server_port}/"
        webbrowser.open("https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(dict(
            client_id=app["client_id"], redirect_uri=redirect, response_type="code",
            state=state, code_challenge=challenge, code_challenge_method="S256",
            scope="https://www.googleapis.com/auth/gmail.send", prompt="consent", access_type="offline")))
        server.timeout = 180
        server.handle_request()
    if not codes:
        raise SystemExit("Authorization cancelled or expired.")
    token = httpx.post("https://oauth2.googleapis.com/token", data=dict(client_id=app["client_id"],
        client_secret=app["client_secret"], redirect_uri=redirect, grant_type="authorization_code",
        code=codes[0], code_verifier=verifier)).raise_for_status().json()
    return dict(GOOGLE_CLIENT_ID=app["client_id"], GOOGLE_CLIENT_SECRET=app["client_secret"],
                GOOGLE_REFRESH_TOKEN=token["refresh_token"])


if __name__ == "__main__":
    os.umask(0o077)
    match sys.argv[1:]:
        case ["gmail", path]:
            settings = gmail(path)
        case ["github"]:
            settings = dict(GITHUB_REPO=input("Allowed owner/repository: ").strip(),
                            GITHUB_TOKEN=getpass("Fine-grained token: ").strip())
        case ["ollama"]:
            settings = dict(OLLAMA_MODEL=input("Installed Ollama model name: ").strip())
        case _:
            raise SystemExit("Choose github, ollama or gmail <desktop-client.json>")
    env = Path(__file__).with_name(".env")
    env.touch(mode=0o600)
    env.chmod(0o600)
    for key, value in settings.items():
        set_key(env, key, value)
    print("Settings saved. Restart the dashboard.")
