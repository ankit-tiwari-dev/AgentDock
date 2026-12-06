import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";
import Timeline from "../components/Timeline.ts";

export default class RulesPage extends BasePage {
  readonly rules: Locator;
  readonly detailTitle: Locator;
  readonly detailTimeline: Timeline;

  constructor(page: Page) {
    super(page);
    this.rules = page.getByTestId("rule-list").getByTestId("rule-item");
    this.detailTitle = page.getByTestId("rule-detail-title");
    this.detailTimeline = new Timeline(page.locator("section", { has: this.detailTitle }));
  }

  async goto(): Promise<void> {
    await this.open("rules");
  }

  rule(ruleId: string): Locator {
    return this.rules.filter({ hasText: ruleId });
  }

  async pick(ruleId: string): Promise<void> {
    await this.rule(ruleId).click();
  }
}
