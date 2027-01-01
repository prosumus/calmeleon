import { openEmbedder } from "@calmeleon/ml/embedder";

import type { EmbedAnswer } from "./embeddings/embed-process.ts";

// The process with the language model. `startEmbedProcess` starts it with the folder of the model,
// sends lists of texts and gets their vectors.
const embedder = openEmbedder(process.argv[2]!);
embedder.catch(() => undefined); // Reported with the first answer.

process.on("message", (texts: string[]) => {
  void answer(texts).then((result) => process.send!(result));
});
process.on("disconnect", () => process.exit());

async function answer(texts: string[]): Promise<EmbedAnswer> {
  try {
    const model = await embedder;
    const vectors: Float32Array[] = [];
    for (const text of texts) vectors.push(await model.embed(text));
    return { vectors };
  } catch (error) {
    return { error: String(error) };
  }
}
