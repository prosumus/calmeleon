import { expect, type Page, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { fillIn, logIn } from "./log-in.ts";

const phone = { width: 390, height: 800 };

/** What a visitor sees at this place, in a tab of its own. */
async function publicTitles(page: Page): Promise<string[]> {
  const visitor = await page.context().newPage();
  await visitor.goto("/?location=aula");
  await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
  const titles = await visitor.getByRole("link", { name: "Chorabend" }).allTextContents();
  await visitor.close();
  return titles;
}

test("an admin corrects an event, hides it and takes everything back", async ({ page }) => {
  await logIn(page, "admin", "/admin/events");
  await page.getByLabel("Suche in Titel und Ort").fill("aula");
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(page.getByText("1 Veranstaltung", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Chorabend" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Chorabend" })).toBeVisible();

  const save = page.getByRole("button", { name: "Speichern" });
  await fillIn(page, {
    Titel: "Großer Chorabend",
    "Uhrzeit des Beginns": "18:30",
    Ende: "2027-09-09",
  });
  await save.click();
  await expect(page.getByText("Diese Angabe ist nicht gültig.")).toBeVisible();
  await expectAccessible(page);

  await fillIn(page, { Ende: "2027-09-10" });
  await save.click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Großer Chorabend" })).toBeVisible();
  const corrections = page.getByRole("listitem").filter({ hasText: "Korrektur aufheben" });
  await expect(corrections).toHaveCount(2);
  await expect(corrections.first()).toContainText("Chorabend");
  await expect(page.getByText("10.09.2027, 18:30 bis 10.09.2027, 21:00").first()).toBeVisible();
  await expect(page.getByText("Geändert: Zeit, Titel").first()).toBeVisible();
  expect(await publicTitles(page)).toEqual(["Großer Chorabend"]);
  await expectAccessible(page);
  await page.setViewportSize(phone);
  await expectAccessible(page);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(phone.width);

  await page.getByRole("button", { name: "Zeit: Korrektur aufheben" }).click();
  await expect(corrections).toHaveCount(1);
  await expect(page.getByLabel("Uhrzeit des Beginns")).toHaveValue("19:00");

  await page.getByRole("button", { name: "Nicht mehr veröffentlichen" }).click();
  await expect(corrections).toHaveCount(2);
  expect(await publicTitles(page)).toEqual([]);
  await page.getByRole("button", { name: "Sichtbarkeit: Korrektur aufheben" }).click();
  await expect(corrections).toHaveCount(1);
  await page.getByRole("button", { name: "Titel: Korrektur aufheben" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Chorabend", exact: true }),
  ).toBeVisible();
  await expect(corrections).toHaveCount(0);
  expect(await publicTitles(page)).toEqual(["Chorabend"]);
});
