import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { PASSWORD, SETUP_CODE } from "../support/login-environment.ts";
import { fillIn } from "./log-in.ts";

// Runs before all other tests, which need the admin.
test("the first login sets the password of the admin", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Erste Anmeldung" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  await fillIn(page, {
    Einrichtungscode: SETUP_CODE,
    "Neues Kennwort": PASSWORD,
    "Neues Kennwort wiederholen": PASSWORD,
  });
  await page.getByRole("button", { name: "Kennwort festlegen und anmelden" }).click();

  await expect(page).toHaveURL("/admin");
  await expect(page.getByText("Angemeldet als admin")).toBeVisible();
});
