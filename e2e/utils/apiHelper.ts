import { request } from "node:http";

export interface RawResponse {
  status: number;
  body: string;
}

/**
 * Sends one request with exactly the headers given. Browsers and Playwright's request context set `Host` themselves,
 * so a forged Host header (DNS rebinding) can only be sent this way.
 */
export function rawRequest(
  baseURL: string,
  { method = "GET", path, headers = {} }: { method?: string; path: string; headers?: Record<string, string> },
): Promise<RawResponse> {
  const { hostname, port } = new URL(baseURL);
  return new Promise((resolve, reject) => {
    const req = request({ host: hostname, port, method, path, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end(method === "GET" ? undefined : "{}");
  });
}
