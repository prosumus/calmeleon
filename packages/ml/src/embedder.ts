import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { Tokenizer } from "@huggingface/tokenizers";

import { checkModelFiles } from "./model-files.ts";

/** Turns texts into vectors. Texts with a similar meaning get similar vectors. */
export interface Embedder {
  /** A vector of length 1, so that the dot product of two is their similarity. */
  embed(text: string): Promise<Float32Array>;
  close(): Promise<void>;
}

/** More than `eventText` returns in most languages. The model itself takes 512. */
const MAX_TOKENS = 256;

/**
 * ONNX Runtime reports its use to Microsoft unless this is set before it is loaded. Therefore never
 * import `onnxruntime-node` in any other way.
 */
function loadRuntime() {
  process.env["ORT_DISABLE_TELEMETRY"] = "1";
  return import("onnxruntime-node");
}

/** Loads the model from a folder, after a look at the checksums. It needs about 350 MB of memory. */
export async function openEmbedder(directory: string): Promise<Embedder> {
  await checkModelFiles(directory);
  const readJson = async (name: string) =>
    JSON.parse(await readFile(join(directory, name), "utf8")) as object;
  const tokenizer = new Tokenizer(
    await readJson("tokenizer.json"),
    await readJson("tokenizer_config.json"),
  );
  const { InferenceSession, Tensor } = await loadRuntime();
  const session = await InferenceSession.create(join(directory, "model.onnx"), {
    // One core is enough, and the others stay free for everything else.
    intraOpNumThreads: 1,
    enableCpuMemArena: false,
  });

  return {
    // One text at a time. In a batch, the 8-bit model lets texts change each other's vectors.
    async embed(text) {
      // The model was trained with this prefix.
      const { ids } = tokenizer.encode(`query: ${text}`);
      const tokens = ids.length > MAX_TOKENS ? [...ids.slice(0, MAX_TOKENS - 1), ids.at(-1)!] : ids;
      const input = (values: number[]) =>
        new Tensor("int64", BigInt64Array.from(values, BigInt), [1, values.length]);
      const { last_hidden_state: output } = await session.run({
        input_ids: input(tokens),
        attention_mask: input(tokens.map(() => 1)),
        token_type_ids: input(tokens.map(() => 0)),
      });
      return averageOf(output!.data as Float32Array, tokens.length);
    },
    close: () => session.release(),
  };
}

/** The average of the vectors of all tokens, with length 1. */
export function averageOf(values: Float32Array, tokens: number): Float32Array {
  const size = values.length / tokens;
  const sum = new Float32Array(size);
  for (let at = 0; at < values.length; at++) sum[at % size]! += values[at]!;
  const length = Math.hypot(...sum);
  return sum.map((value) => value / length);
}
