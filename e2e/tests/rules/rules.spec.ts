import { test, expect } from "../../fixtures/baseFixtures.ts";
import { expectedTotals } from "../../utils/auditLog.ts";

test.describe("rules", { tag: ["@regression", "@rules"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.rulesPage.goto();
  });

  test("every rule that acted is listed once", async ({ allPages, seededProject }) => {
    const { rulesPage } = allPages;
    await expect(rulesPage.rules).toHaveCount(expectedTotals(seededProject.data).rules);
  });

  test("picking a rule shows its reason and the calls it acted on", async ({ allPages }) => {
    const { rulesPage } = allPages;
    await rulesPage.pick("RULE-DENY-SECRETS-READ");
    await expect(rulesPage.detailTitle).toHaveText("RULE-DENY-SECRETS-READ");
    await expect(rulesPage.detailTimeline.rows).toHaveCount(1);
    await expect(rulesPage.detailTimeline.rows).toContainText(".env");
  });
});
