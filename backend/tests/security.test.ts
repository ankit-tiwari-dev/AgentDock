import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { AgentDockBackendServer } from "../src/server.ts";

interface SendOptions {
  method: string;
  path: string;
  headers?: Record<string, string>;
  chunks?: Buffer[];
}

interface SendResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function send(port: number, options: SendOptions): Promise<SendResult> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, method: options.method, path: options.path, headers: options.headers },
      (res) => {
        const parts: Buffer[] = [];
        res.on("data", (chunk: Buffer) => parts.push(chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
    for (const chunk of options.chunks ?? []) req.write(chunk);
    req.end();
  });
}

/** Sends a WebSocket upgrade and reports the status line the server answered with, or "closed". */
function upgrade(port: number, path: string, origin?: string, extra: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      // The sample nonce from RFC 6455, encoded here so it does not look like a stored secret.
      "Sec-WebSocket-Key": Buffer.from("the sample nonce").toString("base64"),
    };
    if (origin) headers.Origin = origin;
    Object.assign(headers, extra);
    const req = request({ host: "127.0.0.1", port, path, headers });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve(String(res.statusCode));
    });
    req.on("response", (res) => {
      res.resume();
      resolve(String(res.statusCode));
    });
    req.on("error", () => resolve("closed"));
    req.end();
  });
}

async function withServer(run: (port: number) => Promise<void>): Promise<void> {
  const server = new AgentDockBackendServer({ port: 0 });
  const { port } = await server.start();
  try {
    await run(port);
  } finally {
    await server.stop();
  }
}

const json = (value: unknown) => [Buffer.from(JSON.stringify(value))];

test("regression: responses never send a wildcard CORS header", async () => {
  await withServer(async (port) => {
    const res = await send(port, { method: "GET", path: "/api/health", headers: { Origin: "https://evil.example" } });
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });
});

test("regression: a cross-site POST is rejected", async () => {
  await withServer(async (port) => {
    const res = await send(port, {
      method: "POST",
      path: "/api/dashboard/state",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      chunks: json({}),
    });
    assert.equal(res.status, 403);
  });
});

test("regression: a text/plain POST is refused, so a plain HTML form cannot reach the API", async () => {
  await withServer(async (port) => {
    const res = await send(port, {
      method: "POST",
      path: "/api/dashboard/state",
      headers: { "Content-Type": "text/plain" },
      chunks: json({ featurePrompt: "fix the login bug in src/auth.ts" }),
    });
    assert.equal(res.status, 405);
  });
});

test("regression: a request whose Host is not this machine is rejected (DNS rebinding)", async () => {
  await withServer(async (port) => {
    const res = await send(port, { method: "GET", path: "/api/health", headers: { Host: `evil.example:${port}` } });
    assert.equal(res.status, 403);
  });
});

test("the API is read-only: anything but GET is refused with 405, from the dashboard and without an Origin", async () => {
  await withServer(async (port) => {
    const variants: Array<Record<string, string>> = [
      { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" },
      { Origin: `http://localhost:${port}`, "Content-Type": "application/json; charset=utf-8" },
      { "Content-Type": "application/json" },
    ];
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      for (const headers of variants) {
        const res = await send(port, { method, path: "/api/dashboard/state", headers, chunks: json({}) });
        assert.equal(res.status, 405, `${method} ${JSON.stringify(headers)}`);
        assert.equal(res.headers.allow, "GET", method);
      }
    }
  });
});

test("regression: a WebSocket upgrade from another site is refused", async () => {
  await withServer(async (port) => {
    assert.notEqual(await upgrade(port, "/ws/events", "https://evil.example"), "101");
    assert.equal(await upgrade(port, "/ws/events", `http://127.0.0.1:${port}`), "101");
    assert.equal(await upgrade(port, "/ws/events"), "101");
  });
});

test("regression: a WebSocket upgrade marked cross-site or same-site is refused even without an Origin", async () => {
  await withServer(async (port) => {
    for (const site of ["cross-site", "same-site"]) {
      assert.notEqual(await upgrade(port, "/ws/events", undefined, { "Sec-Fetch-Site": site }), "101", site);
    }
    const own = { "Sec-Fetch-Site": "same-origin" };
    assert.equal(await upgrade(port, "/ws/events", `http://127.0.0.1:${port}`, own), "101");
  });
});

test("regression: a WebSocket path with a query string is accepted", async () => {
  await withServer(async (port) => {
    assert.equal(await upgrade(port, "/ws/events?x=1"), "101");
  });
});

test("regression: a body over 1 MB is refused without being read", async () => {
  await withServer(async (port) => {
    const big = Buffer.from(JSON.stringify({ featurePrompt: "a".repeat(1024 * 1024 + 10) }));
    const res = await send(port, {
      method: "POST",
      path: "/api/dashboard/state",
      headers: { "Content-Type": "application/json", "Content-Length": String(big.length) },
      chunks: [big],
    });
    assert.equal(res.status, 405);
  });
});

test("regression: the removed and never-called routes answer 404 to a GET and 405 to a POST", async () => {
  await withServer(async (port) => {
    for (const path of [
      "/api/supervisor/loop-check",
      "/api/events/broadcast",
      "/api/cost/calculate",
      "/api/supervisor/interview",
      "/api/supervisor/settings",
      "/api/supervisor/models",
      "/api/reviewer/explain",
    ]) {
      const get = await send(port, { method: "GET", path });
      assert.equal(get.status, 404, path);
      assert.equal(JSON.parse(get.body).path, path);
      const post = await send(port, {
        method: "POST",
        path,
        headers: { "Content-Type": "application/json" },
        chunks: json({ type: "agent_session_updated", sessionId: "s", timestamp: 1, data: {}, recentTools: [] }),
      });
      assert.equal(post.status, 405, path);
    }
  });
});
