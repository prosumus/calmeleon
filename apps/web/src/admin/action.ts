import { AccessDeniedError } from "@calmeleon/core";
import { ZodError } from "zod";

import type messages from "../../messages/de.json";
import { NotFoundError, UsernameTakenError } from "../server/errors.ts";

/** Key of the message in `admin.actionErrors`. */
export type ActionError = keyof (typeof messages)["admin"]["actionErrors"];

/** What a form shows after it was sent. */
export interface ActionState<Result = undefined> {
  error?: ActionError;
  result?: Result;
}

/** Runs a server action and turns the errors people can do something about into messages. */
export async function runAction<Result>(work: () => Promise<Result>): Promise<ActionState<Result>> {
  try {
    return { result: await work() };
  } catch (error) {
    if (error instanceof AccessDeniedError) return { error: "forbidden" };
    if (error instanceof NotFoundError) return { error: "notFound" };
    if (error instanceof UsernameTakenError) return { error: "usernameTaken" };
    if (error instanceof ZodError) return { error: "invalid" };
    throw error;
  }
}
