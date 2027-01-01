import { JobQueueUnavailableError } from "@calmeleon/db";

/**
 * Waits for a request to the worker that follows a saved change. Without the queue the change
 * still counts; the worker then notices it by itself within an hour.
 */
export async function ifPossible(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (error) {
    if (!(error instanceof JobQueueUnavailableError)) throw error;
    console.error("The worker was not told about a change", error);
  }
}
