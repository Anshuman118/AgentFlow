// Personal, ephemeral development preview only. No production identity or credentials.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { review } from "./worker/reviews.ts";
import { markup } from "./app/markup.ts";
import { randomBytes } from "node:crypto";
const db = new DatabaseSync(":memory:");
for (const m of ["0000_mute_goliath", "0001_hesitant_turbo"])
  db.exec(readFileSync("drizzle/" + m + ".sql", "utf8"));
const env = {
  VAULT_KEY: randomBytes(32).toString("base64"),
  DB: {
    prepare(sql) {
      const s = db.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => s.get(...args),
            all: () => ({ results: s.all(...args) }),
            run: () => ({ meta: s.run(...args) }),
          };
        },
      };
    },
  },
};
const address = "127.0.0.1:8894",
  origin = "http://" + address;
createServer(async (req, res) => {
  try {
    if (req.headers.host !== address) {
      res.writeHead(403);
      return res.end();
    }
    if (req.url === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/globals.css">' +
          markup +
          '<script src="/console.js"></script>',
      );
    }
    if (
      ["/console.js", "/globals.css", "/sw.js", "/favicon.svg"].includes(
        req.url,
      )
    ) {
      res.setHeader(
        "Content-Type",
        req.url.endsWith(".css")
          ? "text/css"
          : req.url.endsWith(".svg")
            ? "image/svg+xml"
            : "text/javascript",
      );
      return res.end(
        readFileSync((req.url === "/globals.css" ? "app" : "public") + req.url),
      );
    }
    if (!req.url.startsWith("/api/")) {
      res.writeHead(404);
      return res.end();
    }
    const parts = [];
    for await (const part of req) parts.push(part);
    const r = await review(
      new Request(origin + req.url, {
        method: req.method,
        headers: {
          origin: req.headers.origin || "",
          "content-type": req.headers["content-type"] || "",
          "oai-authenticated-user-id": "dev",
          "oai-authenticated-user-email": "dev@example.org",
        },
        body: parts.length ? Buffer.concat(parts) : undefined,
      }),
      env,
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.writeHead(500);
    res.end();
  }
}).listen(8894, "127.0.0.1", () => console.log(origin));
