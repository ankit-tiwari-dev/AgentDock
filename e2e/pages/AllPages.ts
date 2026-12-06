import { type Page } from "@playwright/test";
import EventDrawer from "./components/EventDrawer.ts";
import Sidebar from "./components/Sidebar.ts";
import OverviewPage from "./overview/OverviewPage.ts";
import ProjectPage from "./project/ProjectPage.ts";
import RulesPage from "./rules/RulesPage.ts";
import SessionsPage from "./sessions/SessionsPage.ts";
import WaitingPage from "./waiting/WaitingPage.ts";

/** Every page object for one browser page; specs get it from the `allPages` fixture. */
export default class AllPages {
  readonly sidebar: Sidebar;
  readonly eventDrawer: EventDrawer;
  readonly overviewPage: OverviewPage;
  readonly waitingPage: WaitingPage;
  readonly sessionsPage: SessionsPage;
  readonly rulesPage: RulesPage;
  readonly projectPage: ProjectPage;

  constructor(page: Page) {
    this.sidebar = new Sidebar(page);
    this.eventDrawer = new EventDrawer(page);
    this.overviewPage = new OverviewPage(page);
    this.waitingPage = new WaitingPage(page);
    this.sessionsPage = new SessionsPage(page);
    this.rulesPage = new RulesPage(page);
    this.projectPage = new ProjectPage(page);
  }
}
