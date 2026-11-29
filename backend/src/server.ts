import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { join, resolve } from "node:path";
import { WebSocketBroadcaster } from "./websocket-server.ts";
import { AuditReadError, type AuditReader, type DashboardEvent } from "./audit-reader.ts";
import { parseSearchQuery, parseTimelineQuery } from "./event-query.ts";
import { cacheControl, contentSecurityPolicy, contentType, decodePath, findExportFile } from "./static-files.ts";
import { ProjectRegistry } from "./projects.ts";
import type { WSEventMessage } from "./types.ts";

const POLL_INTERVAL_MS = 1000;
const TIMELINE_PATH = /^\/api\/sessions\/([^/]+)\/timeline$/;

/** A malformed id gets the same answer as an unknown one. */
function decodeSessionId(raw: string): string | undefined {
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    return undefined;
  }
  // eslint-disable-next-line no-control-regex
  return id.length >= 1 && id.length <= 200 && !/[\u0000-\u001f\u007f]/.test(id) ? id : undefined;
}

/** The dashboard refreshes when it sees one of these types. */
function streamType(event: DashboardEvent): WSEventMessage["type"] {
  if (event.hookEventName === "PreToolUse") return "agent_tool_executing";
  if (event.hookEventName === "PostToolUse") return "agent_tool_completed";
  return "agent_session_updated";
}

export interface ServerConfig {
  port?: number;
  host?: string;
  projectPath?: string;
  /** Several projects, in the order the dashboard lists them; overrides `projectPath`. */
  projectPaths?: string[];
  /** The environment `AGENTDOCK_IN_CONTAINER` is read from. Defaults to process.env. */
  env?: Record<string, string | undefined>;
  /** The Next.js export to serve. Defaults to `frontend/out` next to the backend or the working folder. */
  staticRoot?: string;
  /**
   * The Next.js dev server's address (for example http://localhost:3000), allowed to call the API while you work on
   * the dashboard. Off unless AGENTDOCK_DEV_ORIGIN is set; only a localhost or 127.0.0.1 address is accepted.
   */
  devOrigin?: string;
}

/** Only a plain http address on this machine may be named as the dev origin. */
export function parseDevOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const origin = value.toLowerCase();
  return /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/.test(origin) ? origin : undefined;
}

/**
 * Addresses the standalone backend may listen on. Loopback is the default. `0.0.0.0` and `::` exist for a container,
 * where Docker can only forward a port the server listens on for every address; the container's port must then be
 * published to 127.0.0.1 only. A network card's own address is refused, because it would put the dashboard on the network.
 * Outside the image (`AGENTDOCK_IN_CONTAINER=1`) the wildcards are refused too: the Host check stops browsers, not a
 * LAN client that sends a spoofed Host.
 */
const LISTEN_HOSTS = ["127.0.0.1", "::1", "0.0.0.0", "::"];
const LOOPBACK_HOSTS = ["127.0.0.1", "::1"];
const DEFAULT_PORT = 45820;

/** Set in the image's Dockerfile. */
function isInContainer(env: Record<string, string | undefined>): boolean {
  return env.AGENTDOCK_IN_CONTAINER === "1";
}

export type ListenAddress = { host: string; port: number; loopback: boolean } | { error: string };

/** Reads `AGENTDOCK_HOST` and `AGENTDOCK_PORT`. Unset, the backend listens on 127.0.0.1:45820. */
export function parseListenAddress(env: Record<string, string | undefined>): ListenAddress {
  const host = env.AGENTDOCK_HOST || "127.0.0.1";
  if (!LISTEN_HOSTS.includes(host)) {
    return { error: `AGENTDOCK_HOST must be one of ${LISTEN_HOSTS.join(", ")}; got "${host}".` };
  }
  if (!LOOPBACK_HOSTS.includes(host) && !isInContainer(env)) {
    return {
      error: `AGENTDOCK_HOST=${host} is only for the container image, which publishes the port to 127.0.0.1; use 127.0.0.1 or ::1.`,
    };
  }
  const rawPort = env.AGENTDOCK_PORT || String(DEFAULT_PORT);
  const port = /^\d{1,5}$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!(port >= 1 && port <= 65535)) {
    return { error: `AGENTDOCK_PORT must be a whole number from 1 to 65535; got "${rawPort}".` };
  }
  return { host, port, loopback: LOOPBACK_HOSTS.includes(host) };
}

/** True for 127.0.0.0/8, ::1 and the IPv4-mapped form a dual-stack socket reports for 127.x. */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const v4 = address.startsWith("::ffff:") ? address.slice(7) : address;
  return address === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v4);
}

export class AgentDockBackendServer {
  private server;
  private broadcaster: WebSocketBroadcaster;
  private projects: ProjectRegistry;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private env: Record<string, string | undefined>;
  private staticRoots: string[];
  private devOrigin: string | undefined;
  private port: number;
  private host: string;

  constructor(config?: ServerConfig) {
    this.port = config?.port ?? 45820;
    this.host = config?.host ?? "127.0.0.1";
    this.broadcaster = new WebSocketBroadcaster();
    const paths = config?.projectPaths?.length ? config.projectPaths : [config?.projectPath ?? process.cwd()];
    this.projects = new ProjectRegistry(paths);
    this.env = config?.env ?? process.env;
    this.devOrigin = parseDevOrigin(config?.devOrigin ?? process.env.AGENTDOCK_DEV_ORIGIN);
    this.staticRoots = config?.staticRoot
      ? [config.staticRoot]
      : [
          join(process.cwd(), "frontend", "out"),
          join(process.cwd(), "..", "frontend", "out"),
          join(import.meta.dirname, "..", "..", "frontend", "out"),
        ];

    this.server = createServer((req, res) => {
      this.handleHttpRequest(req, res);
    });

    // Outside a container only this machine may connect, whatever the Host header claims; in one, Docker's 127.0.0.1
    // publish is the boundary and traffic arrives from the bridge gateway.
    if (!isInContainer(this.env)) {
      this.server.on("connection", (socket: Socket) => {
        if (!isLoopbackAddress(socket.remoteAddress)) socket.destroy();
      });
    }

    this.server.on("upgrade", (req: IncomingMessage, socket: Socket) => {
      const pathname = new URL(req.url || "/", "http://localhost").pathname;
      const knownPath = pathname === "/ws/events" || pathname === "/ws";
      if (knownPath && this.isAllowedHost(req.headers.host) && this.isAllowedBrowserSource(req)) {
        this.broadcaster.handleUpgrade(req, socket);
      } else {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      }
    });
  }

  public getBroadcaster(): WebSocketBroadcaster {
    return this.broadcaster;
  }

  public async start(): Promise<{ host: string; port: number }> {
    return new Promise((resolve, reject) => {
      this.server.listen(this.port, this.host, () => {
        const addr = this.server.address();
        if (typeof addr === "object" && addr !== null) {
          this.port = addr.port;
          this.startPolling();
          resolve({ host: this.host, port: this.port });
        } else {
          reject(new Error("Failed to get backend server address"));
        }
      });

      this.server.on("error", (err) => {
        reject(err);
      });
    });
  }

  public async stop(): Promise<void> {
    clearInterval(this.pollTimer);
    for (const project of this.projects.all()) project.reader.close();
    this.broadcaster.closeAll();
    return new Promise((resolve) => {
      this.server.close(() => resolve());
    });
  }

  /** The first project's reader. */
  public getAuditReader(): AuditReader {
    return this.projects.all()[0].reader;
  }

  public getProjects(): ProjectRegistry {
    return this.projects;
  }

  /** Streams every event the daemon has written since the last tick to the connected dashboards. */
  private startPolling(): void {
    this.pollTimer = setInterval(() => this.broadcastNewAuditEvents(), POLL_INTERVAL_MS);
    this.pollTimer.unref();
  }

  public broadcastNewAuditEvents(): number {
    let sent = 0;
    for (const project of this.projects.all()) {
      // The reader swallows its own errors, so one unreadable audit log cannot stop the others.
      const fresh = project.reader.poll();
      for (const event of fresh) {
        this.broadcaster.broadcast({
          type: streamType(event),
          sessionId: event.sessionId,
          timestamp: event.timestamp,
          data: { ...event },
          project: project.id,
        });
      }
      sent += fresh.length;
    }
    return sent;
  }

  /** Only this machine's own names, so a DNS name rebound to 127.0.0.1 is refused. */
  private isAllowedHost(host: string | undefined): boolean {
    if (!host) return false;
    return [`127.0.0.1:${this.port}`, `localhost:${this.port}`, `[::1]:${this.port}`].includes(host.toLowerCase());
  }

  /** No Origin means a non-browser client (the editor extension, curl). A browser must be on the dashboard itself. */
  private isAllowedOrigin(origin: string | undefined): boolean {
    if (origin === undefined) return true;
    if (this.devOrigin !== undefined && origin.toLowerCase() === this.devOrigin) return true;
    return [`http://127.0.0.1:${this.port}`, `http://localhost:${this.port}`, `http://[::1]:${this.port}`].includes(
      origin.toLowerCase(),
    );
  }

  /** A cross-site GET (an image, a no-cors fetch) carries no Origin, so only the browser's Sec-Fetch-Site gives it away. */
  private isAllowedBrowserSource(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (this.devOrigin !== undefined && origin?.toLowerCase() === this.devOrigin) return true;
    if (!this.isAllowedOrigin(origin)) return false;
    const site = req.headers["sec-fetch-site"];
    return site !== "cross-site" && site !== "same-site";
  }

  /** A link from another site may open a dashboard page, which only reads static files and cannot be read back. */
  private isPageNavigation(req: IncomingMessage): boolean {
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    return req.method === "GET" && req.headers["sec-fetch-mode"] === "navigate" && !pathname.startsWith("/api/");
  }

  public handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
    // 1. Only this machine and the dashboard's own page may call the API. There are no CORS headers on purpose:
    // without them a browser stops other sites from reading any response.
    if (!this.isAllowedHost(req.headers.host)) {
      this.sendJson(res, 403, { error: "Forbidden host" });
      return;
    }
    // The one exception to "no CORS": the dev server you named, so the page on its own port can read the answers.
    const fromDevServer = this.devOrigin !== undefined && req.headers.origin?.toLowerCase() === this.devOrigin;
    if (fromDevServer) {
      res.setHeader("Access-Control-Allow-Origin", this.devOrigin!);
      res.setHeader("Vary", "Origin");
    }
    if (!this.isAllowedBrowserSource(req) && !this.isPageNavigation(req)) {
      this.sendJson(res, 403, { error: "Forbidden origin" });
      return;
    }
    if (req.method === "OPTIONS") {
      if (!fromDevServer) {
        this.sendJson(res, 403, { error: "Forbidden origin" });
        return;
      }
      res.setHeader("Access-Control-Allow-Methods", "GET");
      res.writeHead(204);
      res.end();
      return;
    }
    // The dashboard only reads the audit log (D-15): nothing here changes state, so no request body is ever read.
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      this.sendJson(res, 405, { error: "Method Not Allowed" });
      return;
    }

    const url = new URL(req.url || "/", `http://${this.host}:${this.port}`);
    const pathname = url.pathname;

    if (pathname === "/api/health") {
      this.sendJson(res, 200, {
        status: "ok",
        service: "AgentDock Backend Platform",
        version: "0.1.0",
        uptimeSeconds: Math.floor(process.uptime()),
        connectedClients: this.broadcaster.getConnectedClientsCount(),
      });
      return;
    }

    if (pathname === "/api/projects") {
      this.sendJson(res, 200, {
        projects: this.projects.all().map((project) => ({
          id: project.id,
          name: project.name,
          projectPath: project.projectPath,
          available: project.reader.available(),
        })),
      });
      return;
    }

    // Requests name a project only by an id this backend gave out; a path is never resolved.
    const projectRoutes = ["/api/dashboard/state", "/api/events/search"];
    const timelineMatch = TIMELINE_PATH.exec(pathname);
    const project = this.projects.find(url.searchParams.get("project"));
    if ((projectRoutes.includes(pathname) || timelineMatch) && !project) {
      this.sendJson(res, 404, { error: "Unknown project" });
      return;
    }

    if (pathname === "/api/dashboard/state") {
      this.readAudit(res, "state", () => [200, project!.reader.snapshot()], true);
      return;
    }

    if (pathname === "/api/events/search") {
      const query = parseSearchQuery(url.searchParams);
      if (!query.ok) {
        this.sendJson(res, 400, { error: query.error, code: "QUERY_INVALID" });
        return;
      }
      this.readAudit(res, "search", () => [200, project!.reader.searchEvents(query.value)]);
      return;
    }

    if (timelineMatch) {
      const query = parseTimelineQuery(url.searchParams);
      if (!query.ok) {
        this.sendJson(res, 400, { error: query.error, code: "QUERY_INVALID" });
        return;
      }
      const sessionId = decodeSessionId(timelineMatch[1]);
      this.readAudit(res, "timeline", () => {
        const page = sessionId === undefined ? null : project!.reader.sessionTimeline(sessionId, query.value);
        return page ? [200, page] : [404, { error: "Unknown session for this project.", code: "SESSION_NOT_FOUND" }];
      });
      return;
    }

    if (!pathname.startsWith("/api/")) {
      this.serveStatic(res, pathname);
      return;
    }

    // Default 404
    this.sendJson(res, 404, { error: "Not Found", path: pathname });
  }

  private serveStatic(res: ServerResponse, pathname: string): void {
    const decoded = decodePath(pathname);
    if (decoded === undefined) {
      this.sendJson(res, 400, { error: "Malformed URL" });
      return;
    }
    const file = findExportFile(this.staticRoots, decoded);
    if (!file) {
      if (decoded === "/" || decoded === "/index.html") {
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("The dashboard is not built yet. Run npm run build --workspace frontend, then restart the backend.");
        return;
      }
      this.sendJson(res, 404, { error: "Not Found", path: pathname });
      return;
    }
    const type = contentType(file.path);
    const headers: Record<string, string> = {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheControl(decoded),
    };
    if (type.startsWith("text/html")) {
      headers["Content-Security-Policy"] = contentSecurityPolicy(file.body.toString("utf8"), this.port);
      headers["Referrer-Policy"] = "no-referrer";
    }
    res.writeHead(200, headers);
    res.end(file.body);
  }

  /**
   * Answers a live-view read. A database that cannot be read gives 503 and one log line with the route and the
   * SQLite error code: never SQL text, the error message or the search text.
   */
  private readAudit(res: ServerResponse, route: string, read: () => [number, unknown], reportSchema = false): void {
    try {
      const [status, body] = read();
      this.sendJson(res, status, body);
    } catch (err) {
      const code = err instanceof AuditReadError ? err.code : "unknown";
      console.error(`AgentDock Backend: ${route} read failed, code=${code}`);
      if (reportSchema && err instanceof AuditReadError && err.schemaMismatch) {
        this.sendJson(res, 503, {
          error:
            "The audit database is missing a table or column this dashboard reads. Update agentdock-cli and AgentDock to matching versions.",
          code: "SCHEMA_MISMATCH",
        });
        return;
      }
      this.sendJson(res, 503, { error: "The audit database could not be read. Try again.", code: "DB_UNAVAILABLE" });
    }
  }

  private sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
}

// Standalone runner if executed directly
if (process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.js")) {
  const named = process.argv.flatMap((arg, i) =>
    arg === "--project" && process.argv[i + 1] ? [process.argv[i + 1]] : [],
  );
  const projectPaths = (named.length ? named : [process.env.AGENTDOCK_PROJECT ?? "."]).map((p) => resolve(p));
  const listen = parseListenAddress(process.env);
  if ("error" in listen) {
    console.error(`AgentDock Backend did not start: ${listen.error}`);
    process.exitCode = 1;
  } else {
    const server = new AgentDockBackendServer({ host: listen.host, port: listen.port, projectPaths });
    server
      .start()
      .then(({ port }) => {
        // On 0.0.0.0 or :: the address to open is still this machine's: the Host check accepts nothing else.
        const shown = listen.host === "::1" ? "[::1]" : "127.0.0.1";
        console.log(`AgentDock Backend running at http://${shown}:${port}`);
        if (!listen.loopback) {
          console.log(
            `Listening on every address (${listen.host}) for a container. Publish the port to 127.0.0.1 only, ` +
              `for example -p 127.0.0.1:${port}:${port}; anything else puts the audit log on the network.`,
          );
        }
        for (const project of server.getProjects().all()) {
          console.log(
            `Reading the audit log of ${project.projectPath} (${project.reader.databasePath}) as "${project.id}"`,
          );
        }
        console.log(`WebSocket event stream ready at ws://${shown}:${port}/ws/events`);
      })
      .catch((err: unknown) => {
        console.error(`AgentDock Backend failed to start: ${err instanceof Error ? err.message : String(err)}`);
        process.exitCode = 1;
      });
  }
}
