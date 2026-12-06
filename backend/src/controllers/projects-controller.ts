import { sendJson } from "../utils/http.ts";
import type { RequestContext } from "./request-context.ts";

/** GET /api/projects */
export function listProjects(ctx: RequestContext): void {
  sendJson(ctx.res, 200, {
    projects: ctx.projects.all().map((project) => ({
      id: project.id,
      name: project.name,
      projectPath: project.projectPath,
      available: project.reader.available(),
    })),
  });
}
