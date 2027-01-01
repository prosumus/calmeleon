import { expect, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn } from "./log-in.ts";

const phone = { width: 390, height: 800 };

test("an admin accepts one suggestion and rejects another", async ({ page }) => {
  await logIn(page, "admin", "/admin/suggestions");
  const open = page.getByRole("region", { name: "Offene Vorschläge" });
  await expect(open.getByRole("link", { name: "Offene Orchesterprobe" })).toBeVisible();
  await expect(open).toContainText("Organisation Stadt › Musikschule");
  await expect(open).toContainText("Ähnlich: Probe des Orchesters");
  await expectAccessible(page);
  await page.setViewportSize(phone);
  await expectAccessible(page);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(phone.width);

  const rejected = open.getByRole("button", { name: /^Probe für .* ablehnen$/ });
  await rejected.click();
  await expect(rejected).toHaveCount(0);
  const accepted = open.getByRole("button", { name: /^Stadt › Musikschule für .* übernehmen$/ });
  await accepted.click();
  await expect(accepted).toHaveCount(0);

  await open.getByRole("link", { name: "Offene Orchesterprobe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Offene Orchesterprobe");
  await expect(page.getByText("Vorschlag übernommen")).toBeVisible();
  await expect(page.getByText("Vorschlag abgelehnt")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Organisation: Korrektur aufheben" }),
  ).toBeVisible();
});

test("an admin sees how good the suggestions are and changes a limit", async ({ page }) => {
  await logIn(page, "admin", "/admin/suggestions");
  const form = page.locator("form").filter({ has: page.locator('input[value="category"]') });
  await form.getByLabel("Nötige Entscheidungen").fill("0");
  await form.getByRole("button", { name: "Speichern" }).click();
  await expect(form.getByText("Diese Angabe ist nicht gültig.")).toBeVisible();

  await form.getByLabel("Nötige Entscheidungen").fill("210");
  await form.getByRole("button", { name: "Speichern" }).click();
  await expect(form.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByText(/Geprüft an 250 früheren Entscheidungen: 96\s%/)).toHaveCount(2);
  await page.reload();
  await expect(form.getByLabel("Nötige Entscheidungen")).toHaveValue("210");
});
