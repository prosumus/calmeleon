import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { checkModelFiles, fetchModelFiles, MODEL } from "./model-files.ts";

const CONTENT = "the model";
const files = [
  {
    name: "model.onnx",
    path: "onnx/model.onnx",
    sha256: createHash("sha256").update(CONTENT).digest("hex"),
  },
];

let requests: string[];
let answer: { status: number; body: string };
const server = createServer((request, response) => {
  requests.push(request.url!);
  response.writeHead(answer.status).end(answer.body);
});
let url: string;
let root: string;
let directory: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "calmeleon-model-"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/model/`;
});
afterAll(async () => {
  server.close();
  await rm(root, { recursive: true });
});
beforeEach(async () => {
  requests = [];
  answer = { status: 200, body: CONTENT };
  directory = join(await mkdtemp(join(root, "test-")), "model");
});

test("only what is missing or changed is downloaded", async () => {
  expect(await fetchModelFiles(directory, { url, files })).toEqual(["model.onnx"]);
  expect(requests).toEqual(["/model/onnx/model.onnx"]);
  await expect(checkModelFiles(directory, files)).resolves.toBeUndefined();

  expect(await fetchModelFiles(directory, { url, files })).toEqual([]);
  await writeFile(join(directory, "model.onnx"), "something else");
  await expect(checkModelFiles(directory, files)).rejects.toThrow("wrong checksum");
  expect(await fetchModelFiles(directory, { url, files })).toEqual(["model.onnx"]);
});

test.each([
  [{ status: 404, body: CONTENT }, "status 404"],
  [{ status: 200, body: "something else" }, "wrong checksum"],
])("the answer %j leaves no file behind", async (wrong, message) => {
  answer = wrong;
  await expect(fetchModelFiles(directory, { url, files })).rejects.toThrow(message);
  expect(await readdir(directory)).toEqual([]);
  await expect(checkModelFiles(directory, files)).rejects.toThrow("missing");
});

test("the model is fixed to one revision", () => {
  expect(MODEL.url).toMatch(/\/resolve\/[0-9a-f]{40}\/$/);
});
