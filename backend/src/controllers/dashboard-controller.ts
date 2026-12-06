import type { ServerResponse } from "node:http";
import { AuditReadError } from "../models/audit-reader.ts";
import { parseSearchQuery, parseTimelineQuery } from "../utils/event-query.ts";
import { decodeSessionId, sendJson } from "../utils/http.ts";
import type { ProjectRequestContext } from "./request-context.ts";

/**
 * Answers a live-view read. A database that cannot be read gives 503 and one log line with the route and the
 * SQLite error code: never SQL text, the error message or the search text.
 */
function readAudit(res: ServerResponse, route: string, read: () => [number, unknown], reportSchema = false): void {
  try {
    const [status, body] = read();
    sendJson(res, status, body);
  } catch (err) {
    const code = err instanceof AuditReadError ? err.code : "unknown";
    console.error(`AgentDock Backend: ${route} read failed, code=${code}`);
    if (reportSchema && err instanceof AuditReadError && err.schemaMismatch) {
      sendJson(res, 503, {
        error:
          "The audit database is missing a table or column this dashboard reads. Update agentdock-cli and AgentDock to matching versions.",
        code: "SCHEMA_MISMATCH",
      });
      return;
    }
    sendJson(res, 503, { error: "The audit database could not be read. Try again.", code: "DB_UNAVAILABLE" });
  }
}

/** GET /api/dashboard/state?project=<id> */
export function getDashboardState(ctx: ProjectRequestContext): void {
  readAudit(ctx.res, "state", () => [200, ctx.project.reader.snapshot()], true);
}

/** GET /api/events/search?project=<id>&... */
export function searchEvents(ctx: ProjectRequestContext): void {
  const query = parseSearchQuery(ctx.url.searchParams);
  if (!query.ok) {
    sendJson(ctx.res, 400, { error: query.error, code: "QUERY_INVALID" });
    return;
  }
  readAudit(ctx.res, "search", () => [200, ctx.project.reader.searchEvents(query.value)]);
}

/** GET /api/sessions/<id>/timeline?project=<id>&... */
export function getSessionTimeline(ctx: ProjectRequestContext, rawSessionId: string): void {
  const query = parseTimelineQuery(ctx.url.searchParams);
  if (!query.ok) {
    sendJson(ctx.res, 400, { error: query.error, code: "QUERY_INVALID" });
    return;
  }
  const sessionId = decodeSessionId(rawSessionId);
  readAudit(ctx.res, "timeline", () => {
    const page = sessionId === undefined ? null : ctx.project.reader.sessionTimeline(sessionId, query.value);
    return page ? [200, page] : [404, { error: "Unknown session for this project.", code: "SESSION_NOT_FOUND" }];
  });
}
