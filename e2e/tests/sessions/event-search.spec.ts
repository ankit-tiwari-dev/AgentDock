import { test, expect } from "../../fixtures/baseFixtures.ts";

test.describe("search all events", { tag: ["@regression", "@sessions", "@search"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.sessionsPage.goto();
  });

  test("a search finds the call and opens its session at that call", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.searchAllEvents("needle-e2e-7f3");
    await expect(sessionsPage.resultsTimeline.rows).toHaveCount(1);
    await sessionsPage.resultsTimeline.row("needle-e2e-7f3").click();
    await expect(sessionsPage.detailSessionId).toHaveText("ses_docs");
    await expect(sessionsPage.detailTimeline.row("needle-e2e-7f3")).toHaveAttribute("aria-current", "true");
  });

  test("a search with no match says so", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.searchAllEvents("nothing-has-this-text");
    await expect(sessionsPage.results).toContainText("No events match this search.");
  });
});
