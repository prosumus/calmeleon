import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

/** A login name that no other test uses. */
export const newName = () => `p${randomUUID().slice(0, 8)}`;

/** Logs in under this name at the local identity provider. "admin" is an admin. */
export async function logIn(page: Page, name: string, path = "/admin"): Promise<void> {
  await page.goto(path);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.locator('input[name="login"]').fill(name);
  await page.locator('input[name="password"]').fill("any");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(path);
  await expect(page.getByText(`Angemeldet als ${name}`)).toBeVisible();
}
