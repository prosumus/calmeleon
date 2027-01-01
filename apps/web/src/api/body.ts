import type { Hook, z } from "@hono/zod-openapi";

import { toProblems } from "../calendar/event-query.ts";
import {
  type BodyProblem,
  InvalidBodyError,
  InvalidQueryError,
  NotFoundError,
} from "../server/errors.ts";

/** What the API does with input that does not fit its description. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- it is for every kind of input
export const refuseInvalid: Hook<any, any, any, any> = (result) => {
  if (result.success) return;
  // Nothing has an ID that is not a UUID.
  if (result.target === "param") throw new NotFoundError("There is nothing with this ID");
  if (result.target === "json") throw new InvalidBodyError(toBodyProblems(result.error));
  throw new InvalidQueryError(toProblems(result.error));
};

/** What is wrong with a body, by field. */
export function toBodyProblems({ issues }: Pick<z.core.$ZodError, "issues">): BodyProblem[] {
  const problems = new Map<string, BodyProblem>();
  for (const issue of issues) {
    const path = issue.path.map(String);
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) {
        const field = [...path, key].join(".");
        problems.set(field, { field, code: "unknown-field" });
      }
      continue;
    }
    const field = path.join(".");
    // Zod gives no value to look at, but its message says so.
    const isMissing = issue.code === "invalid_type" && issue.message.endsWith("received undefined");
    problems.set(field, { field, code: isMissing ? "missing" : "invalid-value" });
  }
  return [...problems.values()];
}

/** The fields that were sent. Zod leaves out the others, but its types do not say so. */
export const given = <T extends object>(body: T) =>
  body as { [Key in keyof T]: Exclude<T[Key], undefined> };
