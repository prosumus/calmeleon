import type { Source, SyncRun } from "@calmeleon/db";

import type messages from "../../../messages/de.json";

type Texts = (typeof messages)["admin"]["areas"]["sources"];

export type SourceStatus = keyof Texts["status"];

/** What people should know about a source at a glance. */
export function sourceStatus({ enabled }: Source, lastRun: SyncRun | null): SourceStatus {
  if (lastRun?.outcome === "running") return "running";
  // A paused source still waits for its confirmation, but nothing goes wrong until then.
  if (!enabled) return "paused";
  if (!lastRun) return "new";
  return lastRun.outcome === "held" || lastRun.outcome === "failed" ? lastRun.outcome : "ok";
}

export const statusColors = {
  new: "default",
  running: "accent",
  ok: "success",
  held: "warning",
  failed: "danger",
  paused: "default",
} as const satisfies Record<SourceStatus, string>;

/** The stable code at the start of an error, and the status a server answered with. */
export function readSyncError(error: string): { code: string; status: string } {
  const [code = "", message = ""] = error.split(": ", 2);
  return { code, status: /\d{3}$/.exec(message)?.[0] ?? "" };
}
