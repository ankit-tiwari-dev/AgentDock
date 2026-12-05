import { test, expect } from "../../fixtures/baseFixtures.ts";
import { type DashboardPage } from "../../pages/BasePage.ts";

const PAGES: [DashboardPage, string][] = [
  ["overview", "Agent activity"],
  ["waiting", "Waiting on you"],
  ["sessions", "Sessions"],
  ["rules", "Rules"],
  ["project", "Project"],
];

test.describe("sidebar navigation", { tag: ["@smoke", "@navigation"] }, () => {
  test("each link opens its page, marks it current and puts it in the address", async ({ allPages, page }) => {
    const { sidebar, overviewPage } = allPages;
    await overviewPage.goto();
    await expect(sidebar.health).toHaveText("Backend reachable");
    for (const [target, title] of PAGES) {
      await sidebar.goTo(target);
      await expect(overviewPage.title).toHaveText(title);
      await expect(sidebar.link(target)).toHaveAttribute("aria-current", "page");
      await expect(page).toHaveURL(new RegExp(`#${target}$`));
    }
  });

  test("a reload and the Back button keep the developer on the page they chose", async ({ allPages, page }) => {
    const { sidebar, rulesPage } = allPages;
    await rulesPage.goto();
    await expect(rulesPage.title).toHaveText("Rules");
    await rulesPage.reload();
    await expect(rulesPage.title).toHaveText("Rules");
    await sidebar.goTo("project");
    await expect(rulesPage.title).toHaveText("Project");
    await page.goBack();
    await expect(rulesPage.title).toHaveText("Rules");
  });

  test("an unknown address hash falls back to the overview", { tag: "@regression" }, async ({ allPages, page }) => {
    await page.goto("/#no-such-page");
    await expect(allPages.overviewPage.title).toHaveText("Agent activity");
  });
});
