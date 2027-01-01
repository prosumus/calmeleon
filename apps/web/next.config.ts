import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const workspaceRoot = fileURLToPath(new URL("../..", import.meta.url));

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Workspace packages export TypeScript sources.
  transpilePackages: ["@calmeleon/core", "@calmeleon/db", "@calmeleon/ml", "@calmeleon/pipeline"],
  poweredByHeader: false,
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
