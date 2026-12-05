import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";

export type VerdictFilter = "all" | "blocked" | "needs-approval";

export default class OverviewPage extends BasePage {
  readonly liveState: Locator;
  readonly totals: Locator;
  readonly totalToolCalls: Locator;
  readonly totalBlocked: Locator;
  readonly totalApproval: Locator;
  readonly blockedCard: Locator;
  readonly search: Locator;
  readonly rows: Locator;
  readonly noMatch: Locator;
  readonly needsYou: Locator;

  constructor(page: Page) {
    super(page);
    this.liveState = page.getByTestId("live-state");
    this.totals = page.getByTestId("totals");
    this.totalToolCalls = this.totals.getByTestId("total-tool-calls");
    this.totalBlocked = this.totals.getByTestId("total-blocked");
    this.totalApproval = this.totals.getByTestId("total-approval");
    this.blockedCard = this.totals.getByTestId("card-blocked");
    this.search = page.getByTestId("stream-search");
    this.rows = page.getByTestId("stream-table").getByTestId("stream-row");
    this.noMatch = page.getByTestId("stream-no-match");
    this.needsYou = page.getByTestId("needs-you");
  }

  async goto(): Promise<void> {
    await this.open("overview");
  }

  filter(name: VerdictFilter): Locator {
    return this.page.getByTestId(`filter-${name}`);
  }

  row(text: string): Locator {
    return this.rows.filter({ hasText: text });
  }

  async searchFor(text: string): Promise<void> {
    await this.search.fill(text);
  }

  async openRow(text: string): Promise<void> {
    await this.row(text).click();
  }
}
