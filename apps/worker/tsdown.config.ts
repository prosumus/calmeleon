import { defineConfig } from "tsdown";

// Workspace packages export TypeScript sources and are bundled; npm packages stay external.
export default defineConfig({
  entry: ["src/main.ts", "src/embed.ts", "src/schema.ts", "src/backup.ts"],
  format: "esm",
  platform: "node",
  outExtensions: () => ({ js: ".js" }),
  deps: { alwaysBundle: [/^@calmeleon\//] },
  dts: false,
  sourcemap: true,
});
