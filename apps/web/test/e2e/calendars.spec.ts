import { expect, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn, newName } from "./log-in.ts";

test("an editor creates a filtered calendar and opens its link", async ({ page, request }) => {
  const name = newName();
  await logIn(page, "admin", "/admin/calendars");
  await page.getByRole("link", { name: "Neuer Kalender" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Neuer Kalender" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Kurzname im Link").fill(name);
  await page.getByRole("button", { name: /Zuständige Organisation/ }).click();
  await page.getByRole("option", { name: "Stadt", exact: true }).click();

  // The events come from `addPublicEvents`.
  await page.getByRole("button", { name: /^(?!Ohne).*Organisationen mit allem/ }).click();
  await page
    .getByRole("listbox", { name: "Organisationen mit allem darunter" })
    .getByRole("option", { name: "Stadt › Musikschule" })
    .click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Text in Titel oder Beschreibung", { exact: true }).fill("Singen\nLauf");
  await page.getByLabel("Ohne Text in Titel oder Beschreibung").fill("Lauf");
  await page.getByRole("button", { name: "Vorschau" }).click();
  const preview = page.getByRole("status").filter({ hasText: "Nächste Veranstaltungen" });
  await expect(preview.getByText("5 kommende Termine")).toBeVisible();
  await expect(preview.getByText("Offenes Singen").first()).toBeVisible();
  await expect(preview.getByText("Lauf der Musikschule")).toBeHidden();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Stadt › Musikschule").first()).toBeVisible();
  await expect(page.getByText("Kalender angelegt")).toBeVisible();
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const link = await page.getByLabel("ICS-Link").inputValue();
  const feed = await (await request.get(link)).text();
  expect(feed).toContain(`X-WR-CALNAME:${name}`);
  expect(feed).toContain("SUMMARY:Offenes Singen");
  expect(feed).not.toContain("Lauf");

  // The form keeps the filter, and a change shows in the link.
  await page.getByRole("link", { name: "Kalender bearbeiten" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kalender bearbeiten" })).toBeVisible();
  await expect(page.getByLabel("Ohne Text in Titel oder Beschreibung")).toHaveValue("Lauf");
  await page.getByLabel("Ohne Text in Titel oder Beschreibung").fill("Singen");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geändert: Filter")).toBeVisible();
  const changed = await (await request.get(link)).text();
  expect(changed).toContain("SUMMARY:Lauf der Musikschule");
  expect(changed).not.toContain("Singen");

  await page.getByRole("button", { name: "Abschalten" }).click();
  await expect(page.getByText("Dieser Kalender ist abgeschaltet")).toBeVisible();
  expect((await request.get(link)).status()).toBe(404);

  await page.getByRole("button", { name: "Kalender löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL("/admin/calendars");
  await expect(page.getByRole("link", { name })).toBeHidden();
});
