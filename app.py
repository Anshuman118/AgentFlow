import os
import secrets
import sys
import threading
import webbrowser
from pathlib import Path
from email.message import EmailMessage
from email.policy import SMTP

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

import ledger
from demo import run_demo

TOKEN = secrets.token_urlsafe(32)
PORT = int(os.environ.get("AGENTFLOW_PORT", 8787))
ORIGIN = f"http://127.0.0.1:{PORT}"
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])
ledger.setup()


@app.middleware("http")
async def local_review(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        auth = request.headers.get("authorization", "")
        if not secrets.compare_digest(auth.encode(), f"Bearer {TOKEN}".encode()):
            return JSONResponse({"detail": "Reopen the private link from your terminal."}, 401)
        if request.headers.get("origin", ORIGIN) != ORIGIN:
            return JSONResponse({"detail": "Unexpected origin."}, 403)
    response = await call_next(request)
    response.headers.update({
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    })
    return response


@app.get("/api/state")
def get_state():
    return ledger.dashboard()


@app.post("/api/demo")
async def sample():
    return {"ids": await run_demo()}


@app.post("/api/requests/{rid}")
def review(rid: str, choice: ledger.Decision):
    try:
        return ledger.decide(rid, choice)
    except ledger.Conflict as err:
        raise HTTPException(409, str(err)) from err
    except KeyError as err:
        raise HTTPException(404, "Unknown request") from err


@app.get("/api/outputs/{rid}")
def download(rid: str):
    item = ledger.output(rid)
    if not item:
        raise HTTPException(404, "No approved output")
    if item.kind == "email":
        msg = EmailMessage(policy=SMTP)
        msg["X-Unsent"] = "1"
        msg["To"] = item.destination
        msg["Subject"] = item.title
        msg.set_content(item.body)
        data, filename = msg.as_bytes(), "draft.eml"
    else:
        data = f"Project: {item.destination}\nTask: {item.title}\n\n{item.body}\n".encode()
        filename = "task.txt"
    return Response(data, media_type="application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True))

if __name__ == "__main__":
    url = f"{ORIGIN}/#{TOKEN}"
    print(f"Private reviewer link (keep to yourself)\n{url}", flush=True)
    if "--no-browser" not in sys.argv:
        threading.Timer(1, webbrowser.open, args=[url]).start()
    uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False, proxy_headers=False)
