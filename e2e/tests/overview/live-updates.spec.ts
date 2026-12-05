import { test, expect } from "../../fixtures/baseFixtures.ts";
import { expectedTotals } from "../../utils/auditLog.ts";

test.describe("live updates", { tag: ["@regression", "@overview", "@live"] }, () => {
  test("a call the daemon writes shows up without a reload", async ({ allPages, liveProject, page }) => {
    const { overviewPage } = allPages;
    await page.goto(`${liveProject.url}/#overview`);
    const before = expectedTotals(liveProject.data).toolCalls;
    await expect(overviewPage.totalToolCalls).toHaveText(String(before));
    await expect(overviewPage.liveState).toHaveText(/live/i);

    liveProject.addCall("ses_build", "echo written-while-open");

    await expect(overviewPage.row("echo written-while-open")).toBeVisible();
    await expect(overviewPage.totalToolCalls).toHaveText(String(before + 1));
  });
});
