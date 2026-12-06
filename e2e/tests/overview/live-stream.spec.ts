import { test, expect } from "../../fixtures/baseFixtures.ts";
import { expectedTotals } from "../../utils/auditLog.ts";

test.describe("overview live stream", { tag: ["@regression", "@overview"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.overviewPage.goto();
  });

  test("the totals match the audit log", { tag: "@smoke" }, async ({ allPages, seededProject }) => {
    const { overviewPage } = allPages;
    const totals = expectedTotals(seededProject.data);
    await expect.soft(overviewPage.totalToolCalls).toHaveText(String(totals.toolCalls));
    await expect.soft(overviewPage.totalBlocked).toHaveText(String(totals.blocked));
    await expect.soft(overviewPage.totalApproval).toHaveText(String(totals.approval));
  });

  test("the Blocked filter shows only blocked calls", async ({ allPages, seededProject }) => {
    const { overviewPage } = allPages;
    await overviewPage.filter("blocked").click();
    await expect(overviewPage.filter("blocked")).toHaveAttribute("aria-pressed", "true");
    await expect(overviewPage.rows).toHaveCount(expectedTotals(seededProject.data).blocked);
    for (const row of await overviewPage.rows.all()) await expect(row).toContainText("Blocked");
  });

  test("the Blocked card applies the same filter", async ({ allPages, seededProject }) => {
    const { overviewPage } = allPages;
    await overviewPage.blockedCard.click();
    await expect(overviewPage.filter("blocked")).toHaveAttribute("aria-pressed", "true");
    await expect(overviewPage.rows).toHaveCount(expectedTotals(seededProject.data).blocked);
  });

  test("search narrows the stream, and a search with no match says so", async ({ allPages }) => {
    const { overviewPage } = allPages;
    await overviewPage.searchFor("git push --force");
    await expect(overviewPage.rows).toHaveCount(1);
    await expect(overviewPage.rows).toContainText("RULE-ASK-FORCE-PUSH");
    await overviewPage.searchFor("nothing-has-this-text");
    await expect(overviewPage.noMatch).toBeVisible();
  });

  test("a row opens its details with the rule's reason, and the dialog closes", async ({ allPages }) => {
    const { overviewPage, eventDrawer } = allPages;
    await overviewPage.openRow("rm -rf ../shared");
    await expect(eventDrawer.root).toBeVisible();
    await expect(eventDrawer.title).toHaveText("Bash · Blocked");
    await expect(eventDrawer.reason).toHaveText("A recursive delete outside the project is blocked.");
    await eventDrawer.close();
    await expect(eventDrawer.root).toBeHidden();
  });

  test("Needs you lists the request still waiting", async ({ allPages }) => {
    await expect(allPages.overviewPage.needsYou).toContainText("git push --force origin main");
  });
});
