import { z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import { InvalidQueryError, NotFoundError } from "../server/errors.ts";

/** An error as RFC 9457 describes it. Programs look at `code`, which stays the same. */
export const ProblemSchema = z
  .object({
    type: z.literal("about:blank"),
    title: z.string(),
    status: z.int(),
    code: z.enum(["invalid-query", "not-found", "unavailable", "internal"]),
    errors: z
      .array(
        z.object({
          parameter: z.string(),
          code: z.enum(["unknown-parameter", "unknown-value", "invalid-value"]),
        }),
      )
      .optional()
      .openapi({ description: "With `invalid-query`: what is wrong, by parameter" }),
  })
  .openapi("Problem");
type Problem = z.infer<typeof ProblemSchema>;

/** There is no database, so nothing can be answered. */
export class UnavailableError extends Error {
  override name = "UnavailableError";
}

function toProblem(error: Error): Omit<Problem, "type"> {
  if (error instanceof InvalidQueryError) {
    return {
      status: 400,
      code: "invalid-query",
      title: "Some parameters are not valid",
      errors: [...error.problems],
    };
  }
  if (error instanceof NotFoundError) {
    return { status: 404, code: "not-found", title: "There is nothing at this address" };
  }
  if (error instanceof UnavailableError) {
    return { status: 503, code: "unavailable", title: "The calendar is not available" };
  }
  return { status: 500, code: "internal", title: "The request could not be answered" };
}

/** Answers with an error. What went wrong inside is only logged. */
export function answerProblem(error: Error, c: Context): Response {
  const problem = toProblem(error);
  if (problem.code === "internal") console.error(error);
  return c.json({ type: "about:blank", ...problem }, problem.status as ContentfulStatusCode, {
    "Content-Type": "application/problem+json",
    "Cache-Control": "no-store",
  });
}
