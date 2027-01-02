import { expect, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn, newName } from "./log-in.ts";
import { searchAndChoose } from "./search-field.ts";

test("an admin links an organiser from a feed to an organisation", async ({ page }) => {
  await logIn(page, "admin", "/admin/units");
  await page.getByRole("link", { name: "Liste ansehen" }).click();
  await page.getByRole("link", { name: "Kulturamt" }).click();
  await expect(page.getByText("kulturamt@example.org")).toBeVisible();
  await expect(page.getByText("030 123")).toBeVisible();
  await expectAccessible(page);

  await searchAndChoose(
    page.getByRole("combobox", { name: "Organisation" }),
    "Musik",
    "Stadt › Musikschule",
  );
  const organisation = page
    .locator("form")
    .filter({ has: page.getByRole("combobox", { name: "Organisation" }) });
  await organisation.getByRole("button", { name: "Verknüpfen" }).click();
  await expect(page.getByText("Veranstalter aus einer Quelle verknüpft").first()).toBeVisible();
  await page.getByRole("button", { name: "Verknüpfung aufheben" }).click();
  await expect(page.getByRole("button", { name: "Verknüpfung aufheben" })).toHaveCount(0);
});

test("the organisers of feeds are hidden from editors", async ({ page }) => {
  await logIn(page, newName(), "/admin/units");
  await expect(page.locator('a[href="/admin/units/feeds"]')).toHaveCount(0);
  await page.goto("/admin/units/feeds");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("kulturamt@example.org")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Kulturamt" })).toHaveCount(0);
});
