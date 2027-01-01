import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, expect, test } from "vitest";

import { type Embedder, openEmbedder } from "../../src/embedder.ts";

// The real model: `pnpm model:fetch` downloads it. Rankings are checked, not exact numbers, which
// differ a little between processors.
let embedder: Embedder;
let cache: string;
beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), "calmeleon-cache-"));
  process.env["XDG_CACHE_HOME"] = cache;
  embedder = await openEmbedder(fileURLToPath(new URL("../../model/", import.meta.url)));
});
afterAll(() => embedder?.close());

async function similarity(a: string, b: string): Promise<number> {
  const [x, y] = [await embedder.embed(a), await embedder.embed(b)];
  return x.reduce((sum, value, index) => sum + value * y[index]!, 0);
}

test.each([
  ["Weihnachtskonzert des Stadtorchesters", "Christmas concert of the city orchestra"],
  ["Lange Nacht der Museen", "Museumsnacht"],
  ["Sonntagsgottesdienst", "Heilige Messe am Sonntag"],
])("%s is closer to %s than to other events", async (title, same) => {
  const wanted = await similarity(title, same);
  for (const other of ["Excel Grundlagen", "Volleyball-Training", "Blutspende"]) {
    expect(wanted).toBeGreaterThan(await similarity(title, other));
  }
});

test("a text always gives the same vector, of length 1", async () => {
  const [first, second] = [await embedder.embed("Concert"), await embedder.embed("Concert")];

  expect(first).toEqual(second);
  expect(first).toHaveLength(384);
  expect(Math.hypot(...first)).toBeCloseTo(1);
});

test("a very long text and an empty one are possible", async () => {
  for (const text of ["word ".repeat(5000), ""]) {
    expect(Math.hypot(...(await embedder.embed(text)))).toBeCloseTo(1);
  }
});

test("a folder without the model is refused", async () => {
  await expect(openEmbedder("/nowhere")).rejects.toThrow("pnpm model:fetch");
});

// With its reports to Microsoft on, ONNX Runtime keeps an identifier and unsent reports there.
test("the runtime keeps no reports about its use", async () => {
  await embedder.embed("Concert");
  expect(await readdir(cache)).toEqual([]);
});
