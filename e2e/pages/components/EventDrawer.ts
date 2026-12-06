import { type Locator, type Page } from "@playwright/test";

/** The details dialog that opens from a row of the live stream. */
export default class EventDrawer {
  readonly root: Locator;
  readonly title: Locator;
  readonly reason: Locator;
  readonly closeButton: Locator;

  constructor(page: Page) {
    this.root = page.getByTestId("event-drawer");
    this.title = this.root.getByTestId("event-drawer-title");
    this.reason = this.root.getByTestId("event-drawer-reason");
    this.closeButton = this.root.getByTestId("event-drawer-close");
  }

  async close(): Promise<void> {
    await this.closeButton.click();
  }
}
