import { getDashboardState, getSessionTimeline, searchEvents } from "../controllers/dashboard-controller.ts";
import { getHealth } from "../controllers/health-controller.ts";
import { listProjects } from "../controllers/projects-controller.ts";
import type { ProjectRequestContext, RequestContext } from "../controllers/request-context.ts";
import { serveDashboardFile } from "../controllers/static-controller.ts";
import { sendJson } from "../utils/http.ts";

const TIMELINE_PATH = /^\/api\/sessions\/([^/]+)\/timeline$/;

/** The API's GET endpoints. Every one is read-only (D-15). */
const ROUTES: Record<string, (ctx: RequestContext) => void> = {
  "/api/health": getHealth,
  "/api/projects": listProjects,
};

/** Endpoints that read one project's audit log; the project is named by `?project=<id>`. */
const PROJECT_ROUTES: Record<string, (ctx: ProjectRequestContext) => void> = {
  "/api/dashboard/state": getDashboardState,
  "/api/events/search": searchEvents,
};

/** Sends a guarded GET to its controller. */
export function routeRequest(ctx: RequestContext): void {
  const pathname = ctx.url.pathname;
  const plain = Object.hasOwn(ROUTES, pathname) ? ROUTES[pathname] : undefined;
  if (plain) {
    plain(ctx);
    return;
  }

  const projectRoute = Object.hasOwn(PROJECT_ROUTES, pathname) ? PROJECT_ROUTES[pathname] : undefined;
  const timelineMatch = TIMELINE_PATH.exec(pathname);
  if (projectRoute || timelineMatch) {
    // Requests name a project only by an id this backend gave out; a path is never resolved.
    const project = ctx.projects.find(ctx.url.searchParams.get("project"));
    if (!project) {
      sendJson(ctx.res, 404, { error: "Unknown project" });
      return;
    }
    if (projectRoute) projectRoute({ ...ctx, project });
    else getSessionTimeline({ ...ctx, project }, timelineMatch![1]);
    return;
  }

  if (!pathname.startsWith("/api/")) {
    serveDashboardFile(ctx);
    return;
  }
  sendJson(ctx.res, 404, { error: "Not Found", path: pathname });
}
