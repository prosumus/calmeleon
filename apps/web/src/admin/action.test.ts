import { AccessDeniedError } from "@calmeleon/core";
import { expect, test } from "vitest";
import { z } from "zod";

import { NotFoundError, UsernameTakenError } from "../server/errors.ts";
import { runAction } from "./action.ts";

test("an action returns its result", async () => {
  expect(await runAction(() => Promise.resolve(42))).toEqual({ result: 42 });
});

test.each([
  [new AccessDeniedError("no"), "forbidden"],
  [new NotFoundError("gone"), "notFound"],
  [new UsernameTakenError("taken"), "usernameTaken"],
  [z.uuid().safeParse("x").error, "invalid"],
])("%s becomes a message", async (error, key) => {
  expect(await runAction(() => Promise.reject(error as Error))).toEqual({ error: key });
});

test("other errors are not hidden", async () => {
  await expect(runAction(() => Promise.reject(new Error("broken")))).rejects.toThrow("broken");
});
