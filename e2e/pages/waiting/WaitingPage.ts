import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";

export type RequestGroup = "recent" | "earlier";

export default class WaitingPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async goto(): Promise<void> {
    await this.open("waiting");
  }

  group(name: RequestGroup): Locator {
    return this.page.getByTestId(`request-group-${name}`);
  }

  requests(group: RequestGroup): Locator {
    return this.group(group).getByTestId("request-item");
  }

  request(group: RequestGroup, text: string): Locator {
    return this.requests(group).filter({ hasText: text });
  }

  ranState(group: RequestGroup, text: string): Locator {
    return this.request(group, text).getByTestId("request-ran-state");
  }
}
