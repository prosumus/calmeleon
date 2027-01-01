import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Only built-in modules here: the Dockerfile runs this before anything is installed.

export interface ModelFile {
  /** Name in the folder of the model. */
  name: string;
  /** Path in the repository of the model. */
  path: string;
  sha256: string;
}

const REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3";

/** The language model: `multilingual-e5-small`, 8-bit. MIT licence, see `packages/ml/NOTICE.md`. */
export const MODEL = {
  /** Stored with every vector. Vectors of different models cannot be compared. */
  id: `multilingual-e5-small-int8@${REVISION.slice(0, 7)}`,
  url: `https://huggingface.co/intfloat/multilingual-e5-small/resolve/${REVISION}/`,
  files: [
    {
      name: "model.onnx",
      path: "onnx/model_qint8_avx512_vnni.onnx",
      sha256: "dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88",
    },
    {
      name: "tokenizer.json",
      path: "onnx/tokenizer.json",
      sha256: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    },
    {
      name: "tokenizer_config.json",
      path: "onnx/tokenizer_config.json",
      sha256: "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
    },
  ] satisfies ModelFile[],
};

/** A file of the model is missing or is not the one it should be. */
export class ModelFileError extends Error {
  override name = "ModelFileError";
}

/** Throws `ModelFileError` unless every file is there and unchanged. */
export async function checkModelFiles(
  directory: string,
  files: readonly ModelFile[] = MODEL.files,
): Promise<void> {
  for (const { name, sha256 } of files) {
    const found = await hashOf(join(directory, name));
    if (found === null) throw new ModelFileError(`${name} is missing. Run "pnpm model:fetch"`);
    if (found !== sha256) throw new ModelFileError(`${name} has the wrong checksum`);
  }
}

/** Downloads the files that are missing or wrong, and returns their names. */
export async function fetchModelFiles(
  directory: string,
  { url, files }: { url: string; files: readonly ModelFile[] } = MODEL,
): Promise<string[]> {
  await mkdir(directory, { recursive: true });
  const fetched: string[] = [];
  for (const { name, path, sha256 } of files) {
    const target = join(directory, name);
    if ((await hashOf(target)) === sha256) continue;
    const response = await fetch(new URL(path, url));
    if (!response.ok || !response.body) {
      throw new ModelFileError(`${name} cannot be downloaded: status ${response.status}`);
    }
    const part = `${target}.part`;
    await writeFile(part, response.body);
    if ((await hashOf(part)) !== sha256) {
      await rm(part);
      throw new ModelFileError(`${name} has the wrong checksum`);
    }
    await rename(part, target);
    fetched.push(name);
  }
  return fetched;
}

/** `null` if the file does not exist. */
async function hashOf(path: string): Promise<string | null> {
  const hash = createHash("sha256");
  try {
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return hash.digest("hex");
}
