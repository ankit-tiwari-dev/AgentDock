import { test, expect } from "../../fixtures/baseFixtures.ts";

test.describe("waiting on you", { tag: ["@regression", "@waiting"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.waitingPage.goto();
  });

  test("a request from the last 15 minutes with no later run is marked as not run", async ({ allPages }) => {
    const { waitingPage } = allPages;
    await expect(waitingPage.requests("recent")).toHaveCount(1);
    await expect(waitingPage.request("recent", "git push --force origin main")).toContainText("RULE-ASK-FORCE-PUSH");
    await expect(waitingPage.ranState("recent", "git push --force origin main")).toHaveText("No record it ran");
  });

  test("an older request that ran afterwards is under Earlier and marked as run", async ({ allPages }) => {
    const { waitingPage } = allPages;
    await expect(waitingPage.request("earlier", "npm install left-pad")).toBeVisible();
    await expect(waitingPage.ranState("earlier", "npm install left-pad")).toHaveText("✓ Ran afterwards");
  });

  test("the sidebar badge counts the requests with no record they ran", async ({ allPages }) => {
    await expect(allPages.sidebar.link("waiting")).toContainText("1");
  });
});
