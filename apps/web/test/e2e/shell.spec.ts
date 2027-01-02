import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { logIn } from "./log-in.ts";
import { replaceTiles } from "./map-tiles.ts";

const desktop = { width: 1280, height: 800 };
const phone = { width: 390, height: 800 };

async function accessibilityViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return violations;
}

async function expectAccessibleAndFitting(page: Page, path: string) {
  await page.setViewportSize(desktop);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  expect(await accessibilityViolations(page)).toEqual([]);

  await page.setViewportSize(phone);
  expect(await accessibilityViolations(page)).toEqual([]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(phone.width);
}

for (const path of [
  "/",
  "/?view=month",
  "/?view=map",
  "/?unit=nowhere",
  "/login",
  "/login/password",
  "/nirgendwo",
]) {
  test(`${path} is accessible and fits on a phone`, async ({ page }) => {
    await replaceTiles(page);
    await expectAccessibleAndFitting(page, path);
  });
}

for (const path of [
  "/admin",
  "/admin/events",
  "/admin/duplicates",
  "/admin/suggestions",
  "/admin/rules",
  "/admin/calendars",
  "/admin/calendars/new",
  "/admin/sources",
  "/admin/sources/new",
  "/admin/units",
  "/admin/units/feeds",
  "/admin/places",
  "/admin/places/feeds",
  "/admin/users",
  "/admin/api-tokens",
  "/admin/audit-log",
  "/admin/password",
]) {
  test(`${path} is accessible and fits on a phone`, async ({ page }) => {
    await logIn(page, "admin");
    await expectAccessibleAndFitting(page, path);
  });
}

test("the navigation changes the area without loading the page anew", async ({ page }) => {
  await logIn(page, "admin");
  await page.evaluate(() => document.body.setAttribute("data-same-document", ""));

  const navigation = page.getByRole("navigation", { name: "Bereiche der Verwaltung" });
  await navigation.getByRole("link", { name: "Quellen" }).click();

  await expect(page).toHaveURL("/admin/sources");
  await expect(page.getByRole("heading", { level: 1, name: "Quellen" })).toBeVisible();
  await expect(navigation.locator("[aria-current=page]")).toHaveText("Quellen");
  await expect(page.locator("body[data-same-document]")).toHaveCount(1);
});

test("the current area is in view on a phone", async ({ page }) => {
  await page.setViewportSize(phone);
  await logIn(page, "admin", "/admin/api-tokens");

  await expect(page.locator("[aria-current=page]")).toBeInViewport({ ratio: 1 });
});

test("the keyboard can skip the navigation", async ({ page }) => {
  await logIn(page, "admin");
  await page.reload();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Zum Inhalt springen" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("main")).toBeFocused();
});
