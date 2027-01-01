import { fileURLToPath } from "node:url";

import { fetchModelFiles } from "../src/model-files.ts";

// Downloads the language model: `node packages/ml/scripts/fetch-model.ts [folder]`.
const directory = process.argv[2] ?? fileURLToPath(new URL("../model/", import.meta.url));
const fetched = await fetchModelFiles(directory);
console.log(fetched.length > 0 ? `Downloaded ${fetched.join(", ")}` : "The model is complete");
