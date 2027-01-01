import { expect, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { replaceTiles, TILES } from "./map-tiles.ts";

test("a visitor chooses a marker, and the list keeps what is there", async ({ page }) => {
  await replaceTiles(page);
  await page.goto("/?q=Ratssaal");
  await page.getByRole("link", { name: "Karte", exact: true }).click();
  await expect(page).toHaveURL(/view=map/);

  const reading = page.getByRole("link", { name: "Lesung im Ratssaal" });
  await expect(reading).toBeVisible();
  await expect(page.getByRole("link", { name: "Offenes Singen" })).toHaveCount(0);
  await expect(page.getByText("Adresse der Organisation. Der")).toBeVisible();

  // The only marker is in the middle.
  const map = page.getByRole("region", { name: "Karte der Veranstaltungen" });
  await expect(async () => {
    await map.click();
    await expect(page.getByRole("status")).toContainText("an der gewählten Stelle", {
      timeout: 500,
    });
  }).toPass();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Alle Stellen zeigen" }).click();
  await expect(page.getByRole("status")).toContainText("auf der Karte");
  await reading.click();
  await expect(page.getByRole("heading", { level: 1, name: "Lesung im Ratssaal" })).toBeVisible();
});

test("without OpenFreeMap the list remains", async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
  await page.goto("/?view=map&q=Ratssaal");

  await expect(page.getByText("Die Karte kann gerade nicht angezeigt werden.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Lesung im Ratssaal" })).toBeVisible();
});

test("the other views ask OpenFreeMap for nothing", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");
  await page.goto("/?view=month");
  await expect(page.getByRole("link", { name: /Lesung im Ratssaal/ }).first()).toBeVisible();

  expect(requests.filter((url) => url.includes("openfreemap"))).toEqual([]);
});
