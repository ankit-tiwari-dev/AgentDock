import { test, expect } from "../../fixtures/baseFixtures.ts";

test.describe("sessions", { tag: ["@regression", "@sessions"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.sessionsPage.goto();
  });

  test("every session in the audit log is listed", { tag: "@smoke" }, async ({ allPages, seededProject }) => {
    const { sessionsPage } = allPages;
    await expect(sessionsPage.sessions).toHaveCount(seededProject.data.sessions.length);
    await expect.soft(sessionsPage.session("Claude Code")).toContainText("1 blocked");
    await expect.soft(sessionsPage.session("Codex")).toContainText("1 blocked");
  });

  test("picking a session shows its calls in order", async ({ allPages, seededProject }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.pick("Codex");
    await expect(sessionsPage.detailSessionId).toHaveText("ses_docs");
    const docs = seededProject.data.sessions.find((session) => session.id === "ses_docs");
    await expect(sessionsPage.detailTimeline.rows).toHaveCount(docs?.events.length ?? -1);
    await expect(sessionsPage.detailTimeline.rows.first()).toContainText("npm install left-pad");
    await expect(sessionsPage.detailTimeline.rows.last()).toContainText("needle-e2e-7f3");
  });
});
