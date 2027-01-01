import type { z } from "@hono/zod-openapi";

import { ProblemSchema } from "./problem.ts";

// Parts of the description of a route.

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { "application/json": { schema } },
});

export const problem = (description: string) => ({
  description,
  content: { "application/problem+json": { schema: ProblemSchema } },
});
