import type { FullConfig } from "@playwright/test";

import { ADMIN } from "../support/login-environment.ts";
import { Visitor } from "../support/visitor.ts";

/**
 * Logs in the admin once, which creates the account. Tests that run at the same time would
 * otherwise try to create it together, and only one of them can.
 */
export default async function setUp({ projects }: FullConfig): Promise<void> {
  const { pathname } = await new Visitor(projects[0]!.use.baseURL!).logIn(ADMIN);
  if (pathname !== "/admin") throw new Error(`The login of the admin ended at ${pathname}`);
}
