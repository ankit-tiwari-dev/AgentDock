import { test as base } from "@playwright/test";
import AllPages from "../pages/AllPages.ts";
import { loadAuditLog, seedAuditLog, type AuditLogData } from "../utils/auditLog.ts";
import { startBackend, type RunningBackend } from "../utils/backendServer.ts";

/** The backend every test in a worker reads: a throwaway project seeded from `data/audit-log.json`. Read-only. */
export interface SeededProject {
  url: string;
  projectDir: string;
  data: AuditLogData;
}

/** A project of the test's own, for a test that writes to the audit log while the page is open. */
export interface LiveProject extends SeededProject {
  /** Appends a call to the audit log the way the CLI's daemon does. */
  addCall(sessionId: string, command: string): void;
}

type TestFixtures = { allPages: AllPages; liveProject: LiveProject };
type WorkerFixtures = { seededProject: SeededProject };

// Playwright reads a fixture's needs from its first parameter, which must be destructured; browserName is free.
export const test = base.extend<TestFixtures, WorkerFixtures>({
  seededProject: [
    async ({ browserName: _browser }, use) => {
      const data = loadAuditLog();
      const audit = seedAuditLog(data);
      audit.db.close();
      let backend: RunningBackend | undefined;
      try {
        backend = await startBackend(audit.dir);
        await use({ url: backend.url, projectDir: audit.dir, data });
      } finally {
        await backend?.stop();
        audit.cleanup();
      }
    },
    { scope: "worker" },
  ],

  baseURL: async ({ seededProject }, use) => {
    await use(seededProject.url);
  },

  allPages: async ({ page }, use) => {
    await use(new AllPages(page));
  },

  liveProject: async ({ browserName: _browser }, use) => {
    const data = loadAuditLog();
    const audit = seedAuditLog(data);
    let backend: RunningBackend | undefined;
    try {
      backend = await startBackend(audit.dir);
      await use({
        url: backend.url,
        projectDir: audit.dir,
        data,
        addCall: (sessionId, command) => {
          audit.seedEvent(sessionId, { toolName: "Bash", toolInput: { command }, createdAt: Date.now() });
        },
      });
    } finally {
      await backend?.stop();
      audit.cleanup();
    }
  },
});

export { expect } from "@playwright/test";
