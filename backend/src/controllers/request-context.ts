import type { IncomingMessage, ServerResponse } from "node:http";
import type { WebSocketBroadcaster } from "../services/event-stream.ts";
import type { Project, ProjectRegistry } from "../services/project-registry.ts";

/** What a controller gets for one request that already passed the request guard. */
export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  port: number;
  projects: ProjectRegistry;
  broadcaster: WebSocketBroadcaster;
  staticRoots: string[];
}

/** A request for one project's data, after the route found the project by the id this backend gave out. */
export interface ProjectRequestContext extends RequestContext {
  project: Project;
}
