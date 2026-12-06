import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { AgentDockBackendServer } from "../../src/app.ts";

function status(port: number, path: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end();
  });
}

test("regression: tests never inherit the developer's container or dev-origin switches", async () => {
  // A server built without injected settings reads process.env; a developer's AGENTDOCK_DEV_ORIGIN would let a
  // second origin through the gate in every test.
  for (const name of ["AGENTDOCK_IN_CONTAINER", "AGENTDOCK_DEV_ORIGIN"]) {
    assert.equal(process.env[name], undefined, name);
  }
  const server = new AgentDockBackendServer({ port: 0 });
  const { port } = await server.start();
  try {
    assert.equal(await status(port, "/api/health", { Origin: "http://localhost:3000" }), 403);
    const health = (await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(health).sort(), ["connectedClients", "service", "status", "uptimeSeconds", "version"]);
  } finally {
    await server.stop();
  }
});
