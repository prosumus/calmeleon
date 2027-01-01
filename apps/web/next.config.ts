import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const workspaceRoot = fileURLToPath(new URL("../..", import.meta.url));

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Workspace packages export TypeScript sources.
  transpilePackages: ["@calmeleon/core", "@calmeleon/db"],
  poweredByHeader: false,
};

export default config;
