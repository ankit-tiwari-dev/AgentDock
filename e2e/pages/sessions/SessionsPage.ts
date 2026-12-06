import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";
import Timeline from "../components/Timeline.ts";

export default class SessionsPage extends BasePage {
  readonly sessions: Locator;
  readonly detail: Locator;
  readonly detailSessionId: Locator;
  readonly detailTimeline: Timeline;
  readonly searchInput: Locator;
  readonly searchButton: Locator;
  readonly results: Locator;
  readonly resultsTimeline: Timeline;

  constructor(page: Page) {
    super(page);
    this.sessions = page.getByTestId("session-list").getByTestId("session-item");
    this.detail = page.getByTestId("session-detail");
    this.detailSessionId = this.detail.getByTestId("session-id");
    this.detailTimeline = new Timeline(this.detail);
    this.searchInput = page.getByTestId("search-input");
    this.searchButton = page.getByTestId("search-submit");
    this.results = page.getByTestId("search-results");
    this.resultsTimeline = new Timeline(this.results);
  }

  async goto(): Promise<void> {
    await this.open("sessions");
  }

  session(agentName: string): Locator {
    return this.sessions.filter({ hasText: agentName });
  }

  async pick(agentName: string): Promise<void> {
    await this.session(agentName).click();
  }

  async searchAllEvents(text: string): Promise<void> {
    await this.searchInput.fill(text);
    await this.searchButton.click();
  }
}
