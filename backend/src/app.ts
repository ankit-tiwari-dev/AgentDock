import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { join } from "node:path";
import {
  DEFAULT_PORT,
  POLL_INTERVAL_MS,
  isInContainer,
  parseDevOrigin,
  type ServerConfig,
} from "./config/server-config.ts";
import { acceptLoopbackOnly } from "./middlewares/loopback-only.ts";
import { guardRequest, isAllowedUpgrade, type GuardOptions } from "./middlewares/request-guard.ts";
import type { AuditReader } from "./models/audit-reader.ts";
import { routeRequest } from "./routes/index.ts";
import { WebSocketBroadcaster } from "./services/event-stream.ts";
import { broadcastNewAuditEvents } from "./services/live-updates.ts";
import { ProjectRegistry } from "./services/project-registry.ts";

export type { ServerConfig } from "./config/server-config.ts";

/** The dashboard's backend: one HTTP server that guards each request, routes it to a controller, and streams events. */
export class AgentDockBackendServer {
  private server;
  private broadcaster: WebSocketBroadcaster;
  private projects: ProjectRegistry;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private staticRoots: string[];
  private devOrigin: string | undefined;
  private port: number;
  private host: string;

  constructor(config?: ServerConfig) {
    this.port = config?.port ?? DEFAULT_PORT;
    this.host = config?.host ?? "127.0.0.1";
    this.broadcaster = new WebSocketBroadcaster();
    const paths = config?.projectPaths?.length ? config.projectPaths : [config?.projectPath ?? process.cwd()];
    this.projects = new ProjectRegistry(paths);
    this.devOrigin = parseDevOrigin(config?.devOrigin ?? process.env.AGENTDOCK_DEV_ORIGIN);
    this.staticRoots = config?.staticRoot
      ? [config.staticRoot]
      : [
          join(process.cwd(), "frontend", "out"),
          join(process.cwd(), "..", "frontend", "out"),
          join(import.meta.dirname, "..", "..", "frontend", "out"),
        ];

    this.server = createServer((req, res) => this.handleHttpRequest(req, res));
    if (!isInContainer(config?.env ?? process.env)) acceptLoopbackOnly(this.server);
    this.server.on("upgrade", (req: IncomingMessage, socket: Socket) => {
      if (isAllowedUpgrade(req, this.guardOptions())) this.broadcaster.handleUpgrade(req, socket);
      else socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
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

  public broadcastNewAuditEvents(): number {
    return broadcastNewAuditEvents(this.projects, this.broadcaster);
  }

  public handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
    if (guardRequest(req, res, this.guardOptions())) return;
    routeRequest({
      req,
      res,
      url: new URL(req.url || "/", `http://${this.host}:${this.port}`),
      port: this.port,
      projects: this.projects,
      broadcaster: this.broadcaster,
      staticRoots: this.staticRoots,
    });
  }

  private guardOptions(): GuardOptions {
    return { port: this.port, devOrigin: this.devOrigin };
  }

  private startPolling(): void {
    // Mark where each log ends now; marked on the first tick, a row written in the first second was never streamed.
    this.broadcastNewAuditEvents();
    this.pollTimer = setInterval(() => this.broadcastNewAuditEvents(), POLL_INTERVAL_MS);
    this.pollTimer.unref();
  }
}
