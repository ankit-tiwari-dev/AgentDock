import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../utils/http.ts";

export interface GuardOptions {
  /** The port the server really listens on (known only after `listen`, when 0 was asked for). */
  port: number;
  /** The dev server allowed to call the API, from `parseDevOrigin`. */
  devOrigin: string | undefined;
}

/** Only this machine's own names, so a DNS name rebound to 127.0.0.1 is refused. */
export function isAllowedHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host.toLowerCase());
}

/** No Origin means a non-browser client (curl, a script). A browser must be on the dashboard itself. */
function isAllowedOrigin(origin: string | undefined, options: GuardOptions): boolean {
  if (origin === undefined) return true;
  if (options.devOrigin !== undefined && origin.toLowerCase() === options.devOrigin) return true;
  return [
    `http://127.0.0.1:${options.port}`,
    `http://localhost:${options.port}`,
    `http://[::1]:${options.port}`,
  ].includes(origin.toLowerCase());
}

/** A cross-site GET (an image, a no-cors fetch) carries no Origin, so only the browser's Sec-Fetch-Site gives it away. */
export function isAllowedBrowserSource(req: IncomingMessage, options: GuardOptions): boolean {
  const origin = req.headers.origin;
  if (options.devOrigin !== undefined && origin?.toLowerCase() === options.devOrigin) return true;
  if (!isAllowedOrigin(origin, options)) return false;
  const site = req.headers["sec-fetch-site"];
  return site !== "cross-site" && site !== "same-site";
}

/** A link from another site may open a dashboard page, which only reads static files and cannot be read back. */
function isPageNavigation(req: IncomingMessage): boolean {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  return req.method === "GET" && req.headers["sec-fetch-mode"] === "navigate" && !pathname.startsWith("/api/");
}

/**
 * Runs before every route and answers the request itself when it must not reach one. Returns true when it did.
 * Only this machine and the dashboard's own page may call the API. There are no CORS headers on purpose: without
 * them a browser stops other sites from reading any response.
 */
export function guardRequest(req: IncomingMessage, res: ServerResponse, options: GuardOptions): boolean {
  if (!isAllowedHost(req.headers.host, options.port)) {
    sendJson(res, 403, { error: "Forbidden host" });
    return true;
  }
  // The one exception to "no CORS": the dev server you named, so the page on its own port can read the answers.
  const fromDevServer = options.devOrigin !== undefined && req.headers.origin?.toLowerCase() === options.devOrigin;
  if (fromDevServer) {
    res.setHeader("Access-Control-Allow-Origin", options.devOrigin!);
    res.setHeader("Vary", "Origin");
  }
  if (!isAllowedBrowserSource(req, options) && !isPageNavigation(req)) {
    sendJson(res, 403, { error: "Forbidden origin" });
    return true;
  }
  if (req.method === "OPTIONS") {
    if (!fromDevServer) {
      sendJson(res, 403, { error: "Forbidden origin" });
      return true;
    }
    res.setHeader("Access-Control-Allow-Methods", "GET");
    res.writeHead(204);
    res.end();
    return true;
  }
  // The dashboard only reads the audit log (D-15): nothing here changes state, so no request body is ever read.
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendJson(res, 405, { error: "Method Not Allowed" });
    return true;
  }
  return false;
}

/** A WebSocket upgrade passes the same host and browser checks as an API call, on the stream's own paths only. */
export function isAllowedUpgrade(req: IncomingMessage, options: GuardOptions): boolean {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  const knownPath = pathname === "/ws/events" || pathname === "/ws";
  return knownPath && isAllowedHost(req.headers.host, options.port) && isAllowedBrowserSource(req, options);
}
