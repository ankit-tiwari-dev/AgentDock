import { test, expect } from "../../fixtures/baseFixtures.ts";

test.describe("project", { tag: ["@regression", "@project"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.projectPage.goto();
  });

  test("the page names the project and finds its audit log", { tag: "@smoke" }, async ({ allPages, seededProject }) => {
    const { projectPage } = allPages;
    await expect.soft(projectPage.facts).toContainText(seededProject.projectDir);
    await expect.soft(projectPage.facts).toContainText("Found");
    await expect.soft(projectPage.facts).toContainText("Connected");
  });

  test("a connect command is copied to the clipboard", async ({ allPages, page }) => {
    const { projectPage } = allPages;
    await projectPage.copyCommand("ctrlplane init --agent codex");
    await expect(projectPage.toast).toHaveText(/Command copied\./);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("ctrlplane init --agent codex");
  });
});
