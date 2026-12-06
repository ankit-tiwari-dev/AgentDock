import { type Locator } from "@playwright/test";

/** A list of calls in order; the Sessions detail, search results and the Rules detail each hold one. */
export default class Timeline {
  readonly root: Locator;
  readonly rows: Locator;

  constructor(container: Locator) {
    this.root = container.getByTestId("timeline");
    this.rows = this.root.getByTestId("timeline-row");
  }

  row(text: string): Locator {
    return this.rows.filter({ hasText: text });
  }
}
