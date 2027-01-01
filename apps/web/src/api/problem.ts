import { AccessDeniedError } from "@calmeleon/core";
import { JobQueueUnavailableError, OrgUnitCycleError, ReservedSlugError } from "@calmeleon/db";
import { z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import {
  ForeignOriginError,
  InvalidBodyError,
  InvalidQueryError,
  NameTakenError,
  NotFoundError,
  NotHeldError,
  PlaceInUseError,
  PlaceMisfitError,
  PlaceNameTakenError,
  SyncBusyError,
  UnauthorizedError,
  UnitInRulesError,
  UnitInUseError,
} from "../server/errors.ts";

/** What can be wrong with a change, by the class of the error. */
const refusals = [
  [NameTakenError, 409, "name-taken", "Something else has this short name already"],
  [ReservedSlugError, 409, "slug-reserved", "This short name is reserved"],
  [OrgUnitCycleError, 409, "unit-cycle", "A unit cannot be below itself"],
  [UnitInUseError, 409, "unit-in-use", "The unit still has units, sources or calendars"],
  [UnitInRulesError, 409, "unit-in-rules", "The active rules name this unit"],
  [PlaceNameTakenError, 409, "place-name-taken", "A place next to it has this name"],
  [PlaceInUseError, 409, "place-in-use", "There are places inside of it, or a source uses it"],
  [
    PlaceMisfitError,
    409,
    "place-misfit",
    "A place of this kind does not fit there, or has no address",
  ],
  [SyncBusyError, 409, "sync-busy", "The source is being synchronised already"],
  [NotHeldError, 409, "not-held", "The latest run does not wait for a confirmation"],
  [AccessDeniedError, 403, "forbidden", "You do not have the right to do this"],
  [ForeignOriginError, 403, "foreign-origin", "The request comes from another website"],
  [UnauthorizedError, 401, "unauthorized", "Send an API token or log in"],
  [JobQueueUnavailableError, 503, "worker-unavailable", "The worker cannot be reached"],
] as const;

/** An error as RFC 9457 describes it. Programs look at `code`, which stays the same. */
export const ProblemSchema = z
  .object({
    type: z.literal("about:blank"),
    title: z.string(),
    status: z.int(),
    code: z.enum([
      "invalid-query",
      "invalid-body",
      "not-found",
      "unavailable",
      "internal",
      ...refusals.map(([, , code]) => code),
    ]),
    errors: z
      .array(
        z.union([
          z.object({
            parameter: z.string(),
            code: z.enum(["unknown-parameter", "unknown-value", "invalid-value"]),
          }),
          z.object({
            field: z.string(),
            code: z.enum(["unknown-field", "missing", "invalid-value"]),
          }),
        ]),
      )
      .optional()
      .openapi({
        description:
          "With `invalid-query`: what is wrong, by parameter. With `invalid-body`: by field",
      }),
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
  if (error instanceof InvalidBodyError) {
    return {
      status: 400,
      code: "invalid-body",
      title: "The body of the request is not valid",
      errors: [...error.problems],
    };
  }
  // Hono's own refusal of a body that is not JSON.
  if (error instanceof HTTPException && error.status === 400) {
    return { status: 400, code: "invalid-body", title: "The body of the request is not JSON" };
  }
  if (error instanceof HTTPException && error.status === 415) {
    return { status: 415, code: "invalid-body", title: "The body of the request has to be JSON" };
  }
  if (error instanceof HTTPException && error.status === 413) {
    return { status: 413, code: "invalid-body", title: "The body of the request is too large" };
  }
  const refusal = refusals.find(([type]) => error instanceof type);
  if (refusal) return { status: refusal[1], code: refusal[2], title: refusal[3] };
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
    ...(problem.status === 401 && { "WWW-Authenticate": "Bearer" }),
  });
}
