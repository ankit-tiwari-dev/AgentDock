export interface WSEventMessage {
  type: "agent_tool_executing" | "agent_tool_completed" | "agent_session_updated";
  sessionId: string;
  timestamp: number;
  data: Record<string, unknown>;
  /** The id of the project whose audit log the event came from (`GET /api/projects`). */
  project?: string;
}
