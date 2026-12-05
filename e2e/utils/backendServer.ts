import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");

export interface RunningBackend {
  url: string;
  stop(): Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address ? resolve(address.port) : reject(new Error("no free port")),
      );
    });
  });
}

async function waitForHealth(url: string, child: ChildProcess): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`the backend exited with ${child.exitCode}`);
    try {
      if ((await fetch(`${url}/api/health`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("the backend did not answer /api/health within 20 s");
}

/**
 * Starts `node backend/server.ts` on `projectDir`, a throwaway project, and serves the built dashboard. The
 * developer's own AgentDock settings and CLI home are never passed on, so a run cannot read a real project.
 */
export async function startBackend(projectDir: string): Promise<RunningBackend> {
  if (!existsSync(join(ROOT, "frontend", "out", "index.html"))) {
    throw new Error("frontend/out is missing: run npm run build before the e2e tests");
  }
  const port = await freePort();
  const home = mkdtempSync(join(tmpdir(), "agentdock-e2e-home-"));
  const env: NodeJS.ProcessEnv = { ...process.env, AGENTDOCK_PORT: String(port), CTRLPLANE_HOME: home };
  for (const name of ["AGENTDOCK_HOST", "AGENTDOCK_IN_CONTAINER", "AGENTDOCK_DEV_ORIGIN", "AGENTDOCK_PROJECT"]) {
    delete env[name];
  }
  const child = spawn(process.execPath, [join(ROOT, "backend", "server.ts"), "--project", projectDir], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(url, child);
  } catch (err) {
    child.kill();
    rmSync(home, { recursive: true, force: true });
    throw err;
  }
  return {
    url,
    async stop() {
      if (child.exitCode === null) {
        // Windows keeps the project folder open until the backend has really exited.
        const exited = new Promise((resolve) => child.once("exit", resolve));
        child.kill();
        await exited;
      }
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
