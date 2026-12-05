import { sendJson } from "../utils/http.ts";
import type { RequestContext } from "./request-context.ts";

/** GET /api/health */
export function getHealth(ctx: RequestContext): void {
  sendJson(ctx.res, 200, {
    status: "ok",
    service: "AgentDock Backend Platform",
    version: "0.1.0",
    uptimeSeconds: Math.floor(process.uptime()),
    connectedClients: ctx.broadcaster.getConnectedClientsCount(),
  });
}
