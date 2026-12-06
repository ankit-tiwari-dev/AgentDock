"use client";

import { type DashboardSnapshot, type StripMark } from "@/lib/events";

export function PageHead({ title, lede }: { title: string; lede: string }) {
  return (
    <div className="pg-head">
      <h1 data-testid="page-title">{title}</h1>
      <p>{lede}</p>
    </div>
  );
}

/** The backend always sends `source`, so a snapshot without one is the empty stand-in shown before its first answer. */
export function snapshotLoaded(snapshot: DashboardSnapshot): boolean {
  return snapshot.source !== undefined;
}

/** Stands in for a page's lists until the first snapshot; content that replaces it is new, so nothing on screen moves. */
export function LoadingBox({ what }: { what: string }) {
  return (
    <div className="pg-box">
      <p className="pg-empty">Loading {what}…</p>
    </div>
  );
}

/** The backend sends only the newest events, so pages built from them must say when older ones are missing. */
export function PartialNote({ snapshot }: { snapshot: DashboardSnapshot }) {
  if (snapshot.events.length >= snapshot.counts.totalEvents) return null;
  return (
    <p className="pg-note">
      Built from the newest {snapshot.events.length.toLocaleString()} of {snapshot.counts.totalEvents.toLocaleString()}{" "}
      recorded events.
    </p>
  );
}

const MARK_WORDS: Record<StripMark, string> = {
  allowed: "allowed",
  guidance: "guidance",
  approval: "asked you",
  blocked: "blocked",
  observed: "observed",
};

export function VerdictStrip({ marks }: { marks: StripMark[] }) {
  const tally = (Object.keys(MARK_WORDS) as StripMark[])
    .map((mark) => [mark, marks.filter((m) => m === mark).length] as const)
    .filter(([, n]) => n)
    .map(([mark, n]) => `${n} ${MARK_WORDS[mark]}`)
    .join(", ");
  return (
    <span className="pg-strip" role="img" aria-label={`${marks.length} calls: ${tally || "none"}`}>
      {marks.map((mark, index) => (
        <i key={index} className={`pg-t pg-t-${mark}`} />
      ))}
    </span>
  );
}

export function StripLegend() {
  return (
    <div className="pg-legend" aria-hidden="true">
      <span>
        <i className="pg-t pg-t-allowed" />
        Allowed
      </span>
      <span>
        <i className="pg-t pg-t-guidance" />
        Guidance
      </span>
      <span>
        <i className="pg-t pg-t-approval" />
        Asked you
      </span>
      <span>
        <i className="pg-t pg-t-blocked" />
        Blocked
      </span>
      <span>
        <i className="pg-t pg-t-observed" />
        Observed
      </span>
    </div>
  );
}

export function CommandLine({
  label,
  command,
  onCopy,
}: {
  label: string;
  command: string;
  onCopy: (text: string, label: string) => void;
}) {
  return (
    <div className="pg-cmd" data-testid="command-line">
      <span className="pg-cmd-label">{label}</span>
      <code data-testid="command-text">{command}</code>
      <button
        type="button"
        className="ov-btn ov-btn-sm"
        data-testid="command-copy"
        onClick={() => onCopy(command, "Command")}
      >
        Copy
      </button>
    </div>
  );
}

/** The note is in the title for a mouse and in the text for a screen reader; a hover-only tip misses keyboard and touch. */
export function EstimatedMark({ note }: { note: string }) {
  return (
    <span className="pg-est" title={note}>
      estimated<span className="sr-only">: {note}</span>
    </span>
  );
}

/** On a phone the detail sits under the list, so picking an item must bring the detail into view. */
export function revealOnPhone(element: HTMLElement | null) {
  if (element && window.matchMedia("(max-width: 860px)").matches) element.scrollIntoView({ block: "start" });
}
