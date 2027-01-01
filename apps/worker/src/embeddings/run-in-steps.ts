import { setImmediate as breathe } from "node:timers/promises";

/** Runs a long calculation in small steps, so that the worker stays responsive. */
export async function runInSteps<Result>(
  calculation: Generator<undefined, Result>,
  signal: AbortSignal,
): Promise<Result> {
  for (;;) {
    signal.throwIfAborted();
    const step = calculation.next();
    if (step.done) return step.value;
    await breathe();
  }
}
