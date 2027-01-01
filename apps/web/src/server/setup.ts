import { createHash, timingSafeEqual } from "node:crypto";

import type { Repositories } from "@calmeleon/db";
import { hashPassword } from "better-auth/crypto";

import { signIn } from "./auth.ts";
import { LoginError } from "./errors.ts";
import { storePassword } from "./passwords.ts";
import type { Runtime } from "./runtime.ts";
import { ADMIN_USERNAME } from "./username.ts";

/** Whether nobody can administrate calmeleon yet: no admin has a password and is not locked. */
export async function isSetupOpen({
  users,
  passwords,
}: Pick<Repositories, "users" | "passwords">): Promise<boolean> {
  const [all, withPassword] = await Promise.all([users.list(), passwords.listUserIds()]);
  return !all.some(
    ({ id, role, lockedAt }) => role === "admin" && !lockedAt && withPassword.includes(id),
  );
}

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Sets the password of the user "admin", creating the user if needed, and logs them in. */
export async function setUpAdmin(
  { database, settings, auth, limits }: Runtime,
  headers: Headers,
  { code, password }: { code: string; password: string },
): Promise<void> {
  const { setupCode } = settings;
  const isRight = await limits.guard(headers, null, () =>
    Promise.resolve(setupCode !== null && timingSafeEqual(digest(code), digest(setupCode))),
  );
  if (!isRight) throw new LoginError("wrongCode");

  const hash = await hashPassword(password);
  await database.transaction(async (repositories) => {
    if (!(await isSetupOpen(repositories))) throw new LoginError("alreadySetUp");
    const { users, auditLog } = repositories;
    const existing = await users.getByUsername(ADMIN_USERNAME);
    const { id } =
      existing ??
      (await users.create({ username: ADMIN_USERNAME, name: ADMIN_USERNAME, role: "admin" }));
    await users.setRole(id, "admin");
    await users.setLocked(id, null);
    await auditLog.record({
      actorId: null,
      action: "user.set-up",
      targetType: "User",
      targetId: id,
    });
    await storePassword(repositories, id, { hash, actorId: null });
  });
  await signIn(auth, headers, { username: ADMIN_USERNAME, password });
}
