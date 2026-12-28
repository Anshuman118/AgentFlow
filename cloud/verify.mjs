import { review } from "./worker/reviews.ts";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new DatabaseSync(":memory:");
db.exec(readFileSync("drizzle/0000_mute_goliath.sql", "utf8"));
db.exec(readFileSync("drizzle/0001_hesitant_turbo.sql", "utf8"));
const env = process.argv.includes("--postgres") ? await (await import("../deploy/fixture.mjs")).fixture() : {
  DB: {
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
  },
};
const call = (p, body, owner = "one", origin = "https://example.test") =>
  review(
    new Request("https://example.test" + p, {
      headers: {
        "Content-Type": "application/json",
        "oai-authenticated-user-id": owner,
        origin,
      },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    }),
    env,
  );
const rpc = async (method, params) =>
  (await (await call("/mcp", { jsonrpc: "2.0", id: 1, method, params })).json())
    .result;
assert.equal((await rpc("tools/list")).tools.length, 5);
const args = {
  name: "propose_email",
  arguments: {
    recipient: "demo@example.org",
    subject: "test",
    body: "Hi",
    request_key: "demo",
  },
};
const propose = async () =>
  JSON.parse((await rpc("tools/call", args)).content[0].text);
const { id } = await propose();
assert.equal(id, (await propose()).id);
assert.equal(
  (await call("/api/requests/" + id, { action: "approve" }, "other")).status,
  404,
);
assert.equal(
  (
    await call(
      "/api/requests/" + id,
      { action: "approve" },
      "one",
      "https://bad.example",
    )
  ).status,
  403,
);
assert.equal(
  (await call("/api/requests/" + id, { action: "approve" })).status,
  200,
);
assert.equal(
  (await call("/api/requests/" + id, { action: "approve" })).status,
  409,
);
assert.match(
  await (await call("/api/outputs/" + id)).text(),
  /To: demo@example.org/,
);
assert.equal((await call("/api/demo", {})).status, 200);
assert.equal((await (await call("/api/state")).json()).requests.length, 4);
assert.equal(
  (await (await call("/api/state", undefined, "other")).json()).requests.length,
  0,
);
console.log("Cloud MCP, D1 SQL, isolation, decisions and download passed");
const getState = async () => await (await call("/api/state")).json();
const post = async (p, b) => await call("/api/" + p, b);
const who = async (email, status) =>
  review(
    new Request("https://example.test/api/decide-shared", {
      method: "POST",
      headers: {
        origin: "https://example.test",
        "Content-Type": "application/json",
        "oai-authenticated-user-id": "other",
        "oai-authenticated-user-email": email,
      },
      body: JSON.stringify({ id: rid, status }),
    }),
    env,
  );
const rid = (await getState()).requests[0].id;
assert.equal(
  (await post("share", { id: rid, email: "r@example.org", role: "viewer" }))
    .status,
  200,
);
assert.equal((await who("r@example.org", "approved")).status, 403);
await post("share", { id: rid, email: "r@example.org", role: "reviewer" });
assert.equal((await who("wrong@example.org", "approved")).status, 403);
assert.equal((await who("r@example.org", "approved")).status, 200);
assert.equal((await who("r@example.org", "rejected")).status, 403);
const event = JSON.parse(
  (
    await rpc("tools/call", {
      name: "propose_event",
      arguments: {
        start_utc: "2030-03-04T10:00:00Z",
        title: "Demo",
        description: "Test",
        request_key: "hold1",
      },
    })
  ).content[0].text,
);
await post("requests/" + event.id, { action: "approve" });
assert.match(
  await (await call("/api/outputs/" + event.id)).text(),
  /DTEND:20300304T103000Z/,
);
const task = {
  kind: "task",
  destination: "demo/team",
  title: "Check controls",
  body: "Check on phone",
};
assert.equal(
  (
    await post("schedule", {
      draft: task,
      due: Math.floor(Date.now() / 1000),
      period: 3600,
    })
  ).status,
  200,
);
assert.equal((await (await post("run", {})).json()).queued, 1);
assert.equal((await (await post("run", {})).json()).queued, 0);
assert.equal(
  (
    await post("profile", {
      name: "User",
      tone: "Friendly",
      signature: "Bye",
      context: "",
    })
  ).status,
  200,
);
assert.equal((await getState()).profile.tone, "Friendly");
assert.equal(
  (await (await call("/api/state", undefined, "other")).json()).profile.name,
  "",
);
console.log("Delegation, calendar, schedules and preferences passed");
env.VAULT_KEY = Buffer.alloc(32, 1).toString("base64");
let posted = 0;
globalThis.fetch = async (url, options) => {
  const path = String(url);
  if (path.endsWith("/issues")) {
    posted++;
    return Response.json({ html_url: "example" });
  }
  if (path.includes("api.github.com"))
    return Response.json({ has_issues: true });
  if (path.includes("oauth2.googleapis.com"))
    return Response.json({
      access_token: "test",
      refresh_token: "fixture",
      scope: ["gmail.readonly", "gmail.send", "calendar.events.owned"]
        .map((s) => "https://www.googleapis.com/auth/" + s)
        .join(" "),
    });
  if (path.includes("messages?"))
    return Response.json({ messages: [{ id: "abc" }] });
  if (path.includes("messages/abc"))
    return Response.json({
      payload: {
        headers: [
          { name: "From", value: "Test <test@example.org>" },
          { name: "Subject", value: "Invitation" },
        ],
      },
      snippet: "Time?",
    });
  if (path.includes("generateContent"))
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  title: "Re: Invitation",
                  body: "Thank you",
                }),
              },
            ],
          },
        },
      ],
    });
  if (path.includes("generativelanguage")) return Response.json({});
  if (path.includes("calendar/v3"))
    return Response.json(
      options.method === "POST" ? { id: "calendar-item" } : { items: [] },
    );
  throw Error("Unexpected provider");
};
assert.equal(
  (
    await post("connect", {
      provider: "github",
      repo: "demo/team",
      token: "fake-secret",
    })
  ).status,
  200,
);
assert.ok(
  !(await env.DB.prepare("SELECT value FROM settings WHERE name='github'").bind().first())
    .value.includes("fake-secret"),
);
const issue = (await getState()).requests.find(
  (r) => r.original.title === task.title,
);
await post("requests/" + issue.id, { action: "approve" });
assert.equal(
  (await post("deliver/" + issue.id, { ...task, title: "changed" })).status,
  409,
);
assert.equal((await post("deliver/" + issue.id, task)).status, 200);
assert.equal((await post("deliver/" + issue.id, task)).status, 409);
assert.equal(posted, 1);
const auth = await (
  await post("connect", {
    provider: "google",
    client: "fixture",
    secret: "fixture",
  })
).json();
const state = new URL(auth.url).searchParams.get("state");
assert.match(
  (await call("/api/google/callback?code=demo&state=wrong")).headers.get(
    "location",
  ),
  /failed/,
);
assert.match(
  (await call("/api/google/callback?code=demo&state=" + state)).headers.get(
    "location",
  ),
  /connected/,
);
await post("connect", {
  provider: "model",
  model: "test-model",
  key: "demo-key",
});
assert.equal((await (await post("messages", {})).json()).items.length, 1);
assert.equal((await call("/api/messages", {}, "other")).status, 409);
assert.equal(
  (await (await post("inbox", { query: "internship" })).json()).ids.length,
  1,
);
assert.equal(
  (await (await post("inbox", { query: "internship" })).json()).ids.length,
  0,
);
assert.equal(
  (await getState()).requests.find((r) => r.original.body === "Thank you")
    .status,
  "pending",
);
assert.equal(
  (
    await (
      await post(
        "deliver/" + event.id,
        (await getState()).requests.find((r) => r.id === event.id).output,
      )
    ).json()
  ).delivery,
  "delivered",
);
assert.equal(
  (await (await call("/api/state", undefined, "other")).json()).integrations
    .gmail,
  false,
);
console.log("Mocked OAuth, inbox, model, Calendar and GitHub delivery passed");
const keys = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
env.PUSH_SIGNER = JSON.stringify(
  await crypto.subtle.exportKey("jwk", keys.privateKey),
);
let pushes = 0;
globalThis.fetch = async (url, opts) => {
  assert.equal(new URL(url).hostname, "fcm.googleapis.com");
  assert.match(opts.headers.Authorization, /^vapid t=/);
  assert.equal(opts.body, undefined);
  pushes++;
  return new Response(null, { status: 201 });
};
assert.equal(
  (await post("push", { endpoint: "https://example.org" })).status,
  400,
);
assert.equal(
  (await post("push", { endpoint: "https://fcm.googleapis.com/test" })).status,
  200,
);
for (let i = 0; i < 2; i++)
  await post("manual", { ...task, request_key: "push-demo" });
assert.equal(pushes, 2);
console.log(
  "Push subscription test, payload privacy and retry suppression passed",
);
globalThis.fetch = async (url, opts) => {
  if (String(url).includes("pageSize"))
    return Response.json({
      models: [
        {
          name: "models/gemini-demo",
          supportedGenerationMethods: ["generateContent"],
        },
      ],
    });
  if (String(url).includes("generateContent"))
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: "ignored" },
              { text: '{"title":"Test",' },
              { text: '"body":"Hello"}' },
            ],
          },
        },
      ],
    });
  return Response.json({ supportedGenerationMethods: ["generateContent"] });
};
assert.deepEqual(
  (await (await post("connect", { provider: "models" })).json()).models,
  ["gemini-demo"],
);
assert.equal(
  (await post("connect", { provider: "model", model: "models/gemini-demo" }))
    .status,
  200,
);
assert.equal((await post("test-model", {})).status, 200);
const chat = () => post("chat", { kind: "email", prompt: "Hello" });
assert.equal((await (await chat()).json()).body, "Hello");
for (const status of [403, 404, 429, 503]) {
  globalThis.fetch = async () =>
    Response.json({ error: { message: "sensitive data" } }, { status });
  const result = await chat();
  assert.equal(result.status, status);
  assert.ok(!(await result.text()).includes("sensitive data"));
}
globalThis.fetch = async () =>
  Response.json({ candidates: [{ finishReason: "MAX_TOKENS" }] });
assert.equal((await chat()).status, 422);
console.log(
  "Gemini test, saved key reuse, split output, quota and provider errors passed",
);
const requests = [];
globalThis.fetch = async (url, opts) => {
  requests.push(url);
  if (url.includes("pageSize"))
    return Response.json({
      models: [
        "gemini-example-pro",
        "gemini-example-image",
        "gemini-example-flash",
        "gemini-example-flash-lite",
      ].map((name) => ({
        name: "models/" + name,
        supportedGenerationMethods: ["generateContent"],
      })),
    });
  if (
    url.includes("gemini-demo:") ||
    url.includes("gemini-example-flash-lite:")
  )
    return Response.json({}, { status: 404 });
  assert.ok(url.includes("gemini-example-flash:"));
  return Response.json({
    candidates: [
      {
        content: {
          parts: [
            { text: JSON.stringify({ title: "Greeting", body: "Hello" }) },
          ],
        },
      },
    ],
  });
};
const recovered = await (await post("test-model", {})).json();
assert.equal(recovered.model, "gemini-example-flash");
assert.equal((await getState()).integrations.ai, recovered.model);
const before = requests.length;
assert.equal((await (await chat()).json()).model, recovered.model);
assert.equal(requests.length, before + 1);
assert.equal(
  (await (await call("/api/state", undefined, "other")).json()).integrations.ai,
  "",
);
console.log(
  "Unavailable models replaced only after a successful draft, replacement persisted for one user",
);
