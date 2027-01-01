import { expect, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";

test("a visitor filters the events, and the address keeps the filter", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Lesung im Ratssaal" })).toBeVisible();

  await page.getByRole("button", { name: /Organisation/ }).click();
  await page.getByRole("option", { name: "Stadt › Musikschule" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/?unit=stadt/musikschule");
  await expect(page.getByRole("link", { name: "Lesung im Ratssaal" })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Suche" }).fill("singen");
  await expect(page).toHaveURL(/q=singen/);
  await expect(page.getByRole("link", { name: "Lauf der Musikschule" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Offenes Singen" })).toHaveCount(5);

  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Suche" })).toHaveValue("singen");
  await expect(page.getByRole("link", { name: "Offenes Singen" })).toHaveCount(5);

  await page.getByRole("button", { name: "Filter zurücksetzen" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("searchbox", { name: "Suche" })).toHaveValue("");
  await expect(page.getByRole("link", { name: "Lesung im Ratssaal" })).toBeVisible();
});

test("a visitor finds the events in a town, and the place on a map", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^(Alle )?Ort/ }).click();
  await page.getByRole("option", { name: "Musterland › Musterstadt", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/place=/);
  await expect(page.getByRole("link", { name: "Offenes Singen" })).toHaveCount(0);
  await expect(page.getByText("Ratssaal, Rathaus, Musterstadt")).toBeVisible();

  await page.getByRole("link", { name: "Lesung im Ratssaal" }).click();
  await expect(page.getByText("Ratssaal, Rathaus, Marktplatz 1, Musterstadt")).toBeVisible();
  await expect(page.getByRole("link", { name: "In Google Maps öffnen" })).toHaveAttribute(
    "href",
    /^https:\/\/www\.google\.com\/maps\/search\//,
  );
  await expectAccessible(page);
});

test("the filter stays in the month, where the keyboard opens an event", async ({ page }) => {
  await page.goto("/?view=month&q=Lauf");
  await expect(page.getByRole("link", { name: /Abgesagt: Lauf der Musikschule/ })).toBeVisible();

  await page.goto("/?q=Ratssaal");
  await page.getByRole("link", { name: "Monat", exact: true }).click();
  await expect(page).toHaveURL(/view=month/);
  const event = page.getByRole("link", { name: /Lesung im Ratssaal/ });
  await expect(event).toHaveCount(1);
  await expect(page.getByText("Ausstellung der Fotogruppe")).toHaveCount(0);

  await event.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Lesung im Ratssaal" })).toBeVisible();
  await expect(page.getByText("Kalender des Rathauses")).toBeVisible();
  await expectAccessible(page);

  await page.goBack();
  await expect(page).toHaveURL(/q=Ratssaal.*view=month|view=month.*q=Ratssaal/);
  await page.getByRole("link", { name: "Nächster Monat" }).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
});

test("the links to subscribe to hold the filter and the published calendars", async ({
  context,
  page,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?q=Ratssaal");
  await page.getByRole("button", { name: "Abonnieren" }).click();

  const dialog = page.getByRole("dialog", { name: "Kalender abonnieren" });
  const address = `${baseURL}/feeds/events.ics?q=Ratssaal`;
  await expect(dialog.getByRole("textbox", { name: "Mit dem aktuellen Filter" })).toHaveValue(
    address,
  );
  await expect(dialog.getByRole("textbox", { name: "Chor" })).toHaveValue(
    `${baseURL}/feeds/chor.ics`,
  );
  await expectAccessible(page);

  await dialog.getByRole("button", { name: "Link zu „Mit dem aktuellen Filter“ kopieren" }).click();
  await expect(dialog.getByRole("status")).toContainText("ist kopiert");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(address);
  expect(await (await page.request.get(copied)).text()).toContain("SUMMARY:Lesung im Ratssaal");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Abonnieren" })).toBeFocused();
});
