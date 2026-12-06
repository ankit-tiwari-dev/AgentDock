import {
  cacheControl,
  contentSecurityPolicy,
  contentType,
  decodePath,
  findExportFile,
} from "../services/static-files.ts";
import { sendJson } from "../utils/http.ts";
import type { RequestContext } from "./request-context.ts";

/** Any GET outside /api/: a file of the dashboard's static export. */
export function serveDashboardFile(ctx: RequestContext): void {
  const { res } = ctx;
  const pathname = ctx.url.pathname;
  const decoded = decodePath(pathname);
  if (decoded === undefined) {
    sendJson(res, 400, { error: "Malformed URL" });
    return;
  }
  const file = findExportFile(ctx.staticRoots, decoded);
  if (!file) {
    if (decoded === "/" || decoded === "/index.html") {
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("The dashboard is not built yet. Run npm run build --workspace frontend, then restart the backend.");
      return;
    }
    sendJson(res, 404, { error: "Not Found", path: pathname });
    return;
  }
  const type = contentType(file.path);
  const headers: Record<string, string> = {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cacheControl(decoded),
  };
  if (type.startsWith("text/html")) {
    headers["Content-Security-Policy"] = contentSecurityPolicy(file.body.toString("utf8"), ctx.port);
    headers["Referrer-Policy"] = "no-referrer";
  }
  res.writeHead(200, headers);
  res.end(file.body);
}
