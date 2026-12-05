import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";

export default class ProjectPage extends BasePage {
  readonly facts: Locator;
  readonly connectAgent: Locator;
  readonly commands: Locator;
  readonly toast: Locator;

  constructor(page: Page) {
    super(page);
    this.facts = page.getByTestId("project-facts");
    this.connectAgent = page.getByTestId("connect-agent");
    this.commands = this.connectAgent.getByTestId("command-line");
    this.toast = page.getByTestId("toast");
  }

  async goto(): Promise<void> {
    await this.open("project");
  }

  command(text: string): Locator {
    return this.commands.filter({ hasText: text });
  }

  async copyCommand(text: string): Promise<void> {
    await this.command(text).getByTestId("command-copy").click();
  }
}
