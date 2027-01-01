import { fork } from "node:child_process";
import { once } from "node:events";
import { setPriority } from "node:os";

/** Computes the vectors of some texts, in their order. */
export type EmbedTexts = (texts: string[]) => Promise<Float32Array[]>;

/** What the process answers to a list of texts. */
export type EmbedAnswer = { vectors: Float32Array[] } | { error: string };

export interface EmbedProcess extends AsyncDisposable {
  embed: EmbedTexts;
}

export interface EmbedProcessOptions {
  /** `src/embed.ts`, or what it was built into. */
  entry: URL;
  modelDirectory: string;
  /** Ends the process at once. */
  signal: AbortSignal;
}

/**
 * Starts a process with the language model. It is a process of its own so that its memory is free
 * again afterwards, and so that the worker survives whatever goes wrong in the model.
 */
export function startEmbedProcess({
  entry,
  modelDirectory,
  signal,
}: EmbedProcessOptions): EmbedProcess {
  signal.throwIfAborted();
  const child = fork(entry, [modelDirectory], {
    // It reads texts from strangers, and needs neither the database nor its password.
    env: { ORT_DISABLE_TELEMETRY: "1" },
    execArgv: [],
    serialization: "advanced",
  });
  // Syncs and publishing come first.
  if (child.pid !== undefined) setPriority(child.pid, 10);

  const ended = Promise.withResolvers<never>();
  ended.promise.catch(() => undefined); // It also ends when nobody waits for an answer.
  child.once("error", ended.reject);
  child.once("exit", (code, signalName) =>
    ended.reject(new Error(`The language model ended with ${signalName ?? code}`)),
  );
  const stop = () => void child.kill("SIGKILL");
  signal.addEventListener("abort", stop, { once: true });

  return {
    async embed(texts) {
      const answered = once(child, "message") as Promise<[EmbedAnswer]>;
      answered.catch(() => undefined);
      child.send(texts, (error) => error && ended.reject(error));
      const [answer] = await Promise.race([answered, ended.promise]);
      if ("error" in answer) throw new Error(`The language model failed: ${answer.error}`);
      return answer.vectors;
    },
    async [Symbol.asyncDispose]() {
      signal.removeEventListener("abort", stop);
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
      const exited = once(child, "exit");
      stop();
      await exited;
    },
  };
}
