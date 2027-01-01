import { AccessDeniedError } from "@calmeleon/core";
import { JobQueueUnavailableError, OrgUnitCycleError, ReservedSlugError } from "@calmeleon/db";
import { ZodError } from "zod";

import type messages from "../../messages/de.json";
import {
  NameTakenError,
  NotFoundError,
  NotHeldError,
  PlaceInUseError,
  PlaceMisfitError,
  PlaceNameTakenError,
  SyncBusyError,
  UnitInUseError,
  UnitInRulesError,
  UsernameTakenError,
} from "../server/errors.ts";

/** Key of the message in `admin.actionErrors`. */
export type ActionError = keyof (typeof messages)["admin"]["actionErrors"];

/** What a form shows after it was sent. */
export interface ActionState<Result = undefined> {
  error?: ActionError;
  /** Names of the fields whose values were refused. */
  fields?: string[];
  result?: Result;
}

const messageKeys: readonly [new (...args: never[]) => Error, ActionError][] = [
  [AccessDeniedError, "forbidden"],
  [NotFoundError, "notFound"],
  [ZodError, "invalid"],
  [NameTakenError, "nameTaken"],
  [ReservedSlugError, "slugReserved"],
  [UsernameTakenError, "usernameTaken"],
  [OrgUnitCycleError, "unitCycle"],
  [UnitInUseError, "unitInUse"],
  [UnitInRulesError, "unitInRules"],
  [PlaceNameTakenError, "placeNameTaken"],
  [PlaceInUseError, "placeInUse"],
  [PlaceMisfitError, "placeMisfit"],
  [SyncBusyError, "syncBusy"],
  [NotHeldError, "notHeld"],
  [JobQueueUnavailableError, "queueUnavailable"],
];

/** Runs a server action and turns the errors people can do something about into messages. */
export async function runAction<Result>(work: () => Promise<Result>): Promise<ActionState<Result>> {
  try {
    return { result: await work() };
  } catch (error) {
    const key = messageKeys.find(([type]) => error instanceof type)?.[1];
    if (!key) throw error;
    const fields =
      error instanceof ZodError
        ? new Set(error.issues.flatMap(({ path }) => path.slice(0, 1)))
        : [];
    return {
      error: key,
      ...(Array.from(fields).length > 0 && { fields: [...fields].map(String) }),
    };
  }
}
