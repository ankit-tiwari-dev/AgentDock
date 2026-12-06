/** How the backend is configured: the options a caller passes, and the environment variables the standalone server reads. */

export const DEFAULT_PORT = 45820;

/** How often each project's audit log is checked for new rows. */
export const POLL_INTERVAL_MS = 1000;

export interface ServerConfig {
  port?: number;
  host?: string;
  projectPath?: string;
  /** Several projects, in the order the dashboard lists them; overrides `projectPath`. */
  projectPaths?: string[];
  /** The environment `AGENTDOCK_IN_CONTAINER` is read from. Defaults to process.env. */
  env?: Record<string, string | undefined>;
  /** The Next.js export to serve. Defaults to `frontend/out` next to the backend or the working folder. */
  staticRoot?: string;
  /**
   * The Next.js dev server's address (for example http://localhost:3000), allowed to call the API while you work on
   * the dashboard. Off unless AGENTDOCK_DEV_ORIGIN is set; only a localhost or 127.0.0.1 address is accepted.
   */
  devOrigin?: string;
}

/** Only a plain http address on this machine may be named as the dev origin. */
export function parseDevOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const origin = value.toLowerCase();
  return /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/.test(origin) ? origin : undefined;
}

/**
 * Addresses the standalone backend may listen on. Loopback is the default. `0.0.0.0` and `::` exist for a container,
 * where Docker can only forward a port the server listens on for every address; the container's port must then be
 * published to 127.0.0.1 only. A network card's own address is refused, because it would put the dashboard on the network.
 * Outside the image (`AGENTDOCK_IN_CONTAINER=1`) the wildcards are refused too: the Host check stops browsers, not a
 * LAN client that sends a spoofed Host.
 */
const LISTEN_HOSTS = ["127.0.0.1", "::1", "0.0.0.0", "::"];
const LOOPBACK_HOSTS = ["127.0.0.1", "::1"];

/** Set in the image's Dockerfile. */
export function isInContainer(env: Record<string, string | undefined>): boolean {
  return env.AGENTDOCK_IN_CONTAINER === "1";
}

export type ListenAddress = { host: string; port: number; loopback: boolean } | { error: string };

/** Reads `AGENTDOCK_HOST` and `AGENTDOCK_PORT`. Unset, the backend listens on 127.0.0.1:45820. */
export function parseListenAddress(env: Record<string, string | undefined>): ListenAddress {
  const host = env.AGENTDOCK_HOST || "127.0.0.1";
  if (!LISTEN_HOSTS.includes(host)) {
    return { error: `AGENTDOCK_HOST must be one of ${LISTEN_HOSTS.join(", ")}; got "${host}".` };
  }
  if (!LOOPBACK_HOSTS.includes(host) && !isInContainer(env)) {
    return {
      error: `AGENTDOCK_HOST=${host} is only for the container image, which publishes the port to 127.0.0.1; use 127.0.0.1 or ::1.`,
    };
  }
  const rawPort = env.AGENTDOCK_PORT || String(DEFAULT_PORT);
  const port = /^\d{1,5}$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!(port >= 1 && port <= 65535)) {
    return { error: `AGENTDOCK_PORT must be a whole number from 1 to 65535; got "${rawPort}".` };
  }
  return { host, port, loopback: LOOPBACK_HOSTS.includes(host) };
}
