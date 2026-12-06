import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { AgentDockBackendServer } from "../../src/app.ts";
import { createAuditDb } from "../fixtures/live-view-fixture.ts";

interface Harness {
  base: string;
  project: string;
}

/** Node's fetch may drop a browser-only header such as Origin, so these go through node:http. */
function get(h: Harness, path: string, headers: Record<string, string>): Promise<number> {
  const url = new URL(path, h.base);
  return new Promise((resolve, reject) => {
    const req = request({ host: url.hostname, port: url.port, path: url.pathname + url.search, headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end();
  });
}

async function withBackend(run: (h: Harness) => Promise<void>): Promise<void> {
  const audit = createAuditDb();
  audit.seedSession("s1");
  audit.seedEvent("s1");
  const server = new AgentDockBackendServer({ port: 0, projectPaths: [audit.dir] });
  const { port } = await server.start();
  try {
    const base = `http://127.0.0.1:${port}`;
    const { projects } = (await (await fetch(`${base}/api/projects`)).json()) as { projects: Array<{ id: string }> };
    await run({ base, project: projects[0].id });
  } finally {
    await server.stop();
    audit.cleanup();
  }
}

function paths(h: Harness): string[] {
  return [
    "/api/health",
    "/api/projects",
    `/api/dashboard/state?project=${h.project}`,
    `/api/events/search?project=${h.project}`,
    `/api/sessions/s1/timeline?project=${h.project}`,
  ];
}

const FOREIGN: Array<Record<string, string>> = [
  { Origin: "https://evil.example" },
  { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
  { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors" },
  { "Sec-Fetch-Site": "same-site", "Sec-Fetch-Mode": "no-cors" },
];

test("regression: a cross-site GET is refused before it reads the audit log", async () => {
  await withBackend(async (h) => {
    for (const path of paths(h)) {
      for (const headers of FOREIGN)
        assert.equal(await get(h, path, headers), 403, `${path} ${JSON.stringify(headers)}`);
    }
  });
});

test("same-origin, direct and non-browser GETs still pass the gate", async () => {
  await withBackend(async (h) => {
    const own = h.base;
    const allowed: Array<Record<string, string>> = [
      {},
      { Origin: own, "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors" },
      { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors" },
      { "Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate" },
    ];
    for (const path of paths(h)) {
      for (const headers of allowed)
        assert.equal(await get(h, path, headers), 200, `${path} ${JSON.stringify(headers)}`);
    }
  });
});

test("regression: a link from another site still opens the dashboard page, but not an API route", async () => {
  await withBackend(async (h) => {
    const navigate = { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
    assert.notEqual(await get(h, "/", navigate), 403);
    assert.equal(await get(h, `/api/dashboard/state?project=${h.project}`, navigate), 403);
  });
});
