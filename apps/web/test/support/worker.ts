import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../../../worker/test/support/run-worker.ts", import.meta.url));

/** Starts a worker that may fetch feeds from this computer, and waits until it does jobs. */
export async function startTestWorker(databaseUrl: string): Promise<{ stop(): Promise<void> }> {
  const worker = spawn(process.execPath, [entry], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exit = once(worker, "exit");
  await Promise.race([
    once(worker.stdout, "data"),
    exit.then(() => Promise.reject(new Error("the worker has ended"))),
  ]);
  return {
    async stop() {
      worker.kill("SIGTERM");
      await exit;
    },
  };
}
