import { FEED_READER_VERSION, FeedFormatError, parseFeed, planImport } from "@calmeleon/core";
import {
  type Database,
  maskFeedUrl,
  type Source,
  type SyncResult,
  type SyncRun,
} from "@calmeleon/db";
import type { Logger } from "pino";

import { FeedError } from "../feed/feed-error.ts";
import type { FeedDownload, FetchFeed } from "../feed/fetch-feed.ts";
import { contentHash } from "./content-hash.ts";

export interface SyncOptions {
  /**
   * Confirms a held run: as many events as it reported in `removed` may vanish. If even more are
   * missing by now, the new run is held again.
   */
  acceptedRemovals?: number;
  /** Stops the download, for example on shutdown. */
  signal?: AbortSignal;
}

/** Returns the finished log entry, or `null` if the source does not exist (any more). */
export type SyncSource = (sourceId: string, options?: SyncOptions) => Promise<SyncRun | null>;

export interface SyncDependencies {
  database: Database;
  fetchFeed: FetchFeed;
  logger: Logger;
  now?: () => Date;
}

/**
 * Creates the function that fetches a source and stores what changed. A run either stores
 * everything, including its counts, or nothing. A failed run is logged and returned, not thrown.
 */
export function createSourceSync({
  database,
  fetchFeed,
  logger,
  now = () => new Date(),
}: SyncDependencies): SyncSource {
  return async function syncSource(sourceId, { acceptedRemovals, signal } = {}) {
    const source = await database.sources.get(sourceId);
    if (!source) return null;
    const { id: runId } = await database.syncRuns.start(source.id, now());
    const log = logger.child({ source: source.slug, url: maskFeedUrl(source.url), run: runId });

    let run: SyncRun | null;
    try {
      const download = await fetchFeed(source.url, {
        // Without validators, the server cannot answer "unchanged".
        ...(source.readerVersion === FEED_READER_VERSION && { validators: source }),
        ...(signal && { signal }),
      });
      run =
        download.status === "unchanged"
          ? await database.syncRuns.finish(runId, { outcome: "unchanged" }, now())
          : await store(source, runId, download, acceptedRemovals, log);
    } catch (error) {
      run = await database.syncRuns.finish(
        runId,
        { outcome: "failed", error: describeError(error, log) },
        now(),
      );
    }
    if (run) {
      const { outcome, received, added, changed, removed, skipped, error } = run;
      log[outcome === "failed" || outcome === "held" ? "warn" : "info"](
        { outcome, received, added, changed, removed, skipped, error },
        "sync finished",
      );
    }
    return run;
  };

  function store(
    source: Source,
    runId: string,
    { text, etag, lastModified }: Extract<FeedDownload, { status: "downloaded" }>,
    acceptedRemovals: number | undefined,
    log: Logger,
  ): Promise<SyncRun | null> {
    const { events, problems } = parseFeed(text, { defaultTimeZone: source.timeZone });
    if (problems.length > 0) {
      // Without the UID, which is the sender's text.
      log.warn(
        { problems: problems.map(({ code, position }) => ({ code, position })) },
        "problems",
      );
    }
    const received = events.map((event) => ({ event, contentHash: contentHash(event) }));

    return database.transaction(async ({ sources, sourceEvents, syncRuns }) => {
      if (!(await sources.lock(source.id))) return null;
      const at = now();
      const { added, changed, removed, held } = planImport({
        known: await sourceEvents.listBySource(source.id),
        received,
        problems,
        now: at.toISOString(),
        timeZone: source.timeZone,
        ...(acceptedRemovals !== undefined && { acceptedRemovals }),
      });

      if (!held) {
        for (const delivery of [...added, ...changed]) {
          await sourceEvents.upsert({ sourceId: source.id, ...delivery });
        }
        if (removed.length > 0) await sourceEvents.markRemoved(removed, at);
        await sources.saveValidators(source, { etag, lastModified });
      }
      const result: SyncResult = {
        outcome: held ? "held" : "succeeded",
        received: events.length,
        added: added.length,
        changed: changed.length,
        removed: removed.length,
        skipped: problems.filter(({ skipped }) => skipped).length,
      };
      return syncRuns.finish(runId, result, at);
    });
  }
}

/** Text for the run history: a stable code, and a message that never contains the URL. */
export function describeError(error: unknown, log: Logger): string {
  if (error instanceof FeedError || error instanceof FeedFormatError) {
    return `${error.code}: ${error.message}`;
  }
  log.error({ err: error }, "sync failed unexpectedly");
  return "internal-error: The sync failed unexpectedly";
}
