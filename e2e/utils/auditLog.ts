import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createAuditDb,
  type AuditDb,
  type SeedEvent,
  type SeedUsage,
} from "../../backend/test/fixtures/live-view-fixture.ts";

export interface SeedEventSpec extends Omit<SeedEvent, "createdAt"> {
  /** Times are relative to the run, so "the last 15 minutes" means the same thing on every run. */
  minutesAgo: number;
}

export interface SeedSessionSpec {
  id: string;
  agent: string;
  startedMinutesAgo: number;
  usage?: SeedUsage[];
  events: SeedEventSpec[];
}

export interface AuditLogData {
  sessions: SeedSessionSpec[];
}

export function loadAuditLog(name = "audit-log.json"): AuditLogData {
  return JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", name), "utf8")) as AuditLogData;
}

const minutesAgo = (now: number, minutes: number) => now - minutes * 60_000;

/** A throwaway project whose `.ctrlplane/audit.db` holds `data`, built from the CLI's own schema. */
export function seedAuditLog(data: AuditLogData, now = Date.now()): AuditDb {
  const audit = createAuditDb();
  for (const session of data.sessions) {
    audit.seedSession(session.id, { agent: session.agent, startedAt: minutesAgo(now, session.startedMinutesAgo) });
    for (const { minutesAgo: ago, ...event } of session.events) {
      audit.seedEvent(session.id, { ...event, createdAt: minutesAgo(now, ago) });
    }
    if (session.usage) audit.seedUsage(session.id, session.usage);
  }
  return audit;
}

/** What the dashboard should count for `data`: the expected values come from the seed, never from the page. */
export function expectedTotals(data: AuditLogData) {
  const calls = data.sessions
    .flatMap((session) => session.events)
    .filter((e) => (e.eventType ?? "pre_tool") === "pre_tool");
  return {
    toolCalls: calls.length,
    blocked: calls.filter((e) => e.verdict === "DENY").length,
    approval: calls.filter((e) => e.verdict === "REQUIRE_MANUAL_APPROVAL").length,
    rules: new Set(calls.map((e) => e.ruleId).filter(Boolean)).size,
  };
}
