import { expect, type Page, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn, newName } from "./log-in.ts";
import { searchAndChoose } from "./search-field.ts";

/** Adds places on the page that is open. `kind` only if there is a choice. */
async function add(page: Page, names: string[], kind?: string) {
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Anlegen" }) });
  if (kind !== undefined) {
    await form.getByRole("button", { name: /Art/ }).click();
    await page.getByRole("option", { name: kind }).click();
  }
  await form.getByLabel("Namen", { exact: true }).fill(names.join("\n"));
  await form.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByRole("link", { name: names.at(-1)!, exact: true })).toBeVisible();
}

async function open(page: Page, name: string) {
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}

test("an admin adds a town with a building and its rooms", async ({ page }) => {
  const country = newName();
  await logIn(page, "admin", "/admin/places");
  await add(page, [country]);
  await open(page, country);
  await add(page, ["Nachbarstadt", "Musterstadt"]);
  await open(page, "Musterstadt");
  await add(page, ["Rathaus"], "Gebäude");
  await open(page, "Rathaus");
  await expect(page.getByText(`Gebäude in ${country} › Musterstadt`)).toBeVisible();
  await add(page, ["Ratssaal", "Trauzimmer"], "Raum");

  await page.getByLabel("Straße und Hausnummer").fill("Markt 1");
  await page.getByLabel("Koordinaten").fill("hier");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Diese Angabe ist nicht gültig.")).toBeVisible();
  await page.getByLabel("Koordinaten").fill("50.5, 11.25");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geändert: Adresse, Koordinaten")).toBeVisible();
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole("button", { name: "Ort löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByText("In diesem Ort gibt es noch andere")).toBeVisible();
});

test("an admin looks up the address of a building", async ({ page }) => {
  await logIn(page, "admin", "/admin/places");
  const country = newName();
  await add(page, [country]);
  await open(page, country);
  await add(page, ["Musterstadt"]);
  await open(page, "Musterstadt");
  await add(page, ["Schule"], "Gebäude");
  await open(page, "Schule");

  await page.getByLabel("Straße und Hausnummer").fill("schulstr 2");
  await page.getByRole("button", { name: "Bei Google nachschlagen" }).click();
  const found = page.getByRole("button", { name: /^Schulstraße 2, 12345 Musterstadt/ });
  await expect(found).toBeVisible();
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await found.click();

  await expect(page.getByLabel("Straße und Hausnummer")).toHaveValue("Schulstraße 2");
  await expect(page.getByLabel("Koordinaten")).toHaveValue("50.5, 11.25");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geändert: Google-Maps-Link, Adresse, Koordinaten")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Straße und Hausnummer")).toHaveValue("Schulstraße 2");
  await expect(page.getByLabel("Koordinaten")).toHaveValue("50.5, 11.25");
  await expect(page.getByLabel("Google-Maps-Link")).toHaveValue(/query_place_id=ChIJ-school/);
});

test("an admin decides what a text means", async ({ page }) => {
  const country = newName();
  await logIn(page, "admin", "/admin/places");
  await add(page, [country]);
  const entry = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Aula" }) });
  await searchAndChoose(
    entry.getByRole("combobox", { name: "Ort" }),
    country.slice(0, -1),
    country,
  );
  await expectAccessible(page);
  await entry.getByRole("button", { name: "Zuordnen" }).click();

  const undo = page.getByRole("button", { name: "Aula: Entscheidung aufheben" });
  await expect(undo).toBeVisible();
  await expect(entry).toHaveCount(0);
  await expectAccessible(page);
  await undo.click();
  await expect(entry).toBeVisible();
});
