import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { PASSWORD } from "../support/login-environment.ts";

/** A user name that no other test uses. */
export const newName = () => `p${randomUUID().slice(0, 8)}`;

/** Fills in fields by their label. */
export async function fillIn(page: Page, values: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
}

/** Logs in under this name. Creates the user first, unless it is "admin", who is an admin. */
export async function logIn(page: Page, username: string, path = "/admin"): Promise<void> {
  await page.goto(path);
  if (username !== "admin") {
    const { hostname, port } = new URL(page.url());
    const response = await fetch(`http://${hostname}:${Number(port) + 1}/${username}`);
    expect(response.ok).toBe(true);
  }
  await fillIn(page, { Benutzername: username, Kennwort: PASSWORD });
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByText(`Angemeldet als ${username}`)).toBeVisible();
}
