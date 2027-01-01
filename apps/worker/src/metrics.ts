import type { Database, SyncRun } from "@calmeleon/db";
import { collectDefaultMetrics, Counter, Gauge, Registry } from "@prometheus-io/client";
import type { PgBoss } from "pg-boss";

export interface Metrics {
  /** Counts a finished sync. */
  countRun(run: Pick<SyncRun, "outcome">): void;
  /** Everything in the text format of Prometheus. Reads the database. */
  read(): Promise<{ contentType: string; text: string }>;
}

export interface MetricsDependencies {
  database: Pick<Database, "sources" | "suggestions" | "matchDecisions">;
  boss: Pick<PgBoss, "getQueues" | "getQueueStats">;
}

/**
 * What the worker reports to Prometheus. What is in the database is read at every request, so it
 * is right after a restart as well. docs/installation.md lists the metrics.
 */
export function createMetrics({ database, boss }: MetricsDependencies): Metrics {
  const registry = new Registry();
  const registers = [registry];
  collectDefaultMetrics({ register: registry });

  const runs = new Counter({
    name: "calmeleon_sync_runs_total",
    help: "Finished syncs since the worker started",
    labelNames: ["outcome"],
    registers,
  });
  const sourceGauge = (name: string, help: string) =>
    new Gauge({ name: `calmeleon_source_${name}`, help, labelNames: ["source"], registers });
  const lastSuccess = sourceGauge(
    "last_success_timestamp_seconds",
    "Start of the last sync that did not fail; 0 if there was none",
  );
  const failures = sourceGauge("failures", "Syncs that failed since the last good one");
  const interval = sourceGauge("interval_seconds", "How often the source is synchronised");
  const held = sourceGauge("held", "1 if the last sync waits for the decision of an editor");
  const jobs = new Gauge({
    name: "calmeleon_queue_jobs",
    help: "Jobs in the queue of the worker",
    labelNames: ["queue", "state"],
    registers,
  });

  const decided = new Gauge({
    name: "calmeleon_suggestions_decided",
    help: "Suggestions that people have accepted or rejected",
    labelNames: ["kind", "verdict"],
    registers,
  });

  async function readSources() {
    const schedules = await database.sources.listSchedules();
    // Deleted and paused sources disappear.
    for (const gauge of [lastSuccess, failures, interval, held]) gauge.reset();
    for (const schedule of schedules) {
      const { slug: source, lastSuccessAt } = schedule;
      lastSuccess.set({ source }, (lastSuccessAt?.getTime() ?? 0) / 1000);
      failures.set({ source }, schedule.failures);
      interval.set({ source }, schedule.intervalMinutes * 60);
      held.set({ source }, schedule.held ? 1 : 0);
    }
  }

  async function readQueues() {
    for (const { name: queue } of await boss.getQueues()) {
      const [stats] = await boss.getQueueStats(queue);
      if (!stats) continue;
      jobs.set({ queue, state: "waiting" }, stats.queuedCount);
      jobs.set({ queue, state: "active" }, stats.activeCount);
      jobs.set({ queue, state: "failed" }, stats.failedCount);
    }
  }

  async function readSuggestions() {
    for (const kind of ["unit", "category"] as const) {
      const { accepted, rejected } = await database.suggestions.countDecided(kind);
      decided.set({ kind, verdict: "accepted" }, accepted);
      decided.set({ kind, verdict: "rejected" }, rejected);
    }
    const { same, different } = await database.matchDecisions.countByReason("meaning");
    decided.set({ kind: "duplicate", verdict: "accepted" }, same);
    decided.set({ kind: "duplicate", verdict: "rejected" }, different);
  }

  return {
    countRun: ({ outcome }) => runs.inc({ outcome }),
    async read() {
      await Promise.all([readSources(), readQueues(), readSuggestions()]);
      return { contentType: registry.contentType, text: await registry.metrics() };
    },
  };
}
