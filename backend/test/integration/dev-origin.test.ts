import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { AgentDockBackendServer } from "../../src/app.ts";
import { parseDevOrigin } from "../../src/config/server-config.ts";

function call(port: number, method: string, path: string, origin: string, body?: string, site?: string) {
  return new Promise<{ status: number; allow: unknown; methods: unknown }>((resolve, reject) => {
    const headers: Record<string, string> = { Origin: origin };
    if (site !== undefined) headers["Sec-Fetch-Site"] = site;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method === "OPTIONS") headers["Access-Control-Request-Method"] = "GET";
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      res.resume();
      res.on("end", () =>
        resolve({
          status: res.statusCode ?? 0,
          allow: res.headers["access-control-allow-origin"],
          methods: res.headers["access-control-allow-methods"],
        }),
      );
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function withServer(devOrigin: string | undefined, fn: (port: number) => Promise<void>) {
  const server = new AgentDockBackendServer({ port: 0, devOrigin });
  const { port } = await server.start();
  try {
    await fn(port);
  } finally {
    await server.stop();
  }
}

const body = JSON.stringify({});

test("without a dev origin, the Next.js dev port is just another website", async () => {
  await withServer(undefined, async (port) => {
    const post = await call(port, "POST", "/api/dashboard/state", "http://localhost:3000", body);
    assert.equal(post.status, 403);
    assert.equal(post.allow, undefined);
    assert.equal((await call(port, "OPTIONS", "/api/dashboard/state", "http://localhost:3000")).status, 403);
  });
});

test("the named dev origin may read the API, preflights only GET, and gets 405 for anything else; no other origin may", async () => {
  await withServer("http://localhost:3000", async (port) => {
    const preflight = await call(port, "OPTIONS", "/api/dashboard/state", "http://localhost:3000");
    assert.equal(preflight.status, 204);
    assert.equal(preflight.allow, "http://localhost:3000");
    assert.equal(preflight.methods, "GET");
    const read = await call(port, "GET", "/api/dashboard/state", "http://localhost:3000");
    assert.equal(read.status, 200);
    assert.equal(read.allow, "http://localhost:3000");
    const post = await call(port, "POST", "/api/dashboard/state", "http://localhost:3000", body);
    assert.equal(post.status, 405);
    const other = await call(port, "POST", "/api/dashboard/state", "http://localhost:3001", body);
    assert.equal(other.status, 403);
    assert.equal(other.allow, undefined);
  });
});

test("regression: the named dev server may GET across sites, another local port may not", async () => {
  await withServer("http://localhost:3000", async (port) => {
    const dev = await call(port, "GET", "/api/health", "http://localhost:3000", undefined, "same-site");
    assert.equal(dev.status, 200);
    assert.equal(dev.allow, "http://localhost:3000");
    const devByIp = await call(port, "GET", "/api/health", "http://localhost:3000", undefined, "cross-site");
    assert.equal(devByIp.status, 200);
    const other = await call(port, "GET", "/api/health", "http://localhost:3001", undefined, "same-site");
    assert.equal(other.status, 403);
  });
});

test("only a plain http address on this machine can be named as the dev origin", () => {
  assert.equal(parseDevOrigin("http://localhost:3000"), "http://localhost:3000");
  assert.equal(parseDevOrigin("HTTP://127.0.0.1:3000"), "http://127.0.0.1:3000");
  for (const bad of [
    "https://evil.example",
    "http://localhost.evil.example:3000",
    "*",
    "http://localhost:3000/",
    "null",
  ]) {
    assert.equal(parseDevOrigin(bad), undefined, bad);
  }
});
