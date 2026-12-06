import type { DashboardEvent } from "../models/audit-reader.ts";
import type { WSEventMessage } from "../models/event-message.ts";
import type { WebSocketBroadcaster } from "./event-stream.ts";
import type { ProjectRegistry } from "./project-registry.ts";

/** The dashboard refreshes when it sees one of these types. */
function streamType(event: DashboardEvent): WSEventMessage["type"] {
  if (event.hookEventName === "PreToolUse") return "agent_tool_executing";
  if (event.hookEventName === "PostToolUse") return "agent_tool_completed";
  return "agent_session_updated";
}

/** Streams every event the daemon has written since the last check to the connected dashboards; returns how many. */
export function broadcastNewAuditEvents(projects: ProjectRegistry, broadcaster: WebSocketBroadcaster): number {
  let sent = 0;
  for (const project of projects.all()) {
    // The reader swallows its own errors, so one unreadable audit log cannot stop the others.
    const fresh = project.reader.poll();
    for (const event of fresh) {
      broadcaster.broadcast({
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
