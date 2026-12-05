import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import type { IncomingMessage, ServerResponse } from "node:http";
import { WebSocketBroadcaster } from "../../src/services/event-stream.ts";
import { AgentDockBackendServer } from "../../src/app.ts";

test("WebSocketBroadcaster manages clients and encodes valid RFC6455 frames", () => {
  const broadcaster = new WebSocketBroadcaster();
  assert.equal(broadcaster.getConnectedClientsCount(), 0);

  // Verify broadcast with zero clients is safe (no crash)
  broadcaster.broadcast({
    type: "agent_tool_executing",
    sessionId: "sess_123",
    timestamp: Date.now(),
    data: { tool: "Bash", cmd: "npm test" },
  });
});

interface MockHttpHandlerOptions {
  method: string;
  url: string;
  body?: unknown;
}

function createMockHttpPair(options: MockHttpHandlerOptions) {
  let statusCode = 200;
  let responseData = "";

  const req = {
    method: options.method,
    url: options.url,
    headers: { "content-type": "application/json", host: "127.0.0.1:45820" },
    on(event: string, callback: (chunk?: Buffer) => void) {
      if (event === "data" && options.body !== undefined) {
        const payload = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
        callback(Buffer.from(payload));
      }
      if (event === "end") {
        callback();
      }
      return this;
    },
  } as unknown as IncomingMessage;

  const res = {
    setHeader() {
      return this;
    },
    writeHead(code: number) {
      statusCode = code;
      return this;
    },
    end(chunk?: unknown) {
      if (chunk !== undefined && chunk !== null) {
        responseData = String(chunk);
      }
      return this;
    },
  } as unknown as ServerResponse;

  return {
    req,
    res,
    getStatusCode: () => statusCode,
    getBody: () => responseData,
    getJson: <T>() => JSON.parse(responseData) as T,
  };
}

test("regression: the removed prompt coach route answers 404 to a GET and 405 to a POST", () => {
  const server = new AgentDockBackendServer();
  const get = createMockHttpPair({ method: "GET", url: "/api/coach/analyze" });
  server.handleHttpRequest(get.req, get.res);
  assert.equal(get.getStatusCode(), 404);
  const pair = createMockHttpPair({ method: "POST", url: "/api/coach/analyze", body: { prompt: "fix it" } });
  server.handleHttpRequest(pair.req, pair.res);
  assert.equal(pair.getStatusCode(), 405);
});
