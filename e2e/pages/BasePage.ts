import { type Locator, type Page } from "@playwright/test";

export type DashboardPage = "overview" | "waiting" | "sessions" | "rules" | "project";

/** What every dashboard page has: a URL hash of its own and a page title. */
export default class BasePage {
  readonly page: Page;
  readonly title: Locator;

  constructor(page: Page) {
    this.page = page;
    this.title = page.getByTestId("page-title");
  }

  /** Opens a page by its address hash, the way a bookmark or a reload does. */
  async open(hash: DashboardPage): Promise<void> {
    await this.page.goto(`/#${hash}`);
  }

  async reload(): Promise<void> {
    await this.page.reload();
  }
}
