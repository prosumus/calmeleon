import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, type Page, test as base } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn, newName } from "./log-in.ts";

const event = (uid: string, title: string, day = "20990101") =>
  `BEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${title}\r\nDTSTART;VALUE=DATE:${day}\r\nEND:VEVENT\r\n`;
const calendar = (...events: string[]) =>
  `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Stadtkalender\r\n${events.join("")}END:VCALENDAR\r\n`;

interface Feed {
  url: string;
  /** What the server answers; `null` for an error. */
  body: string | null;
}

const test = base.extend<{ feed: Feed }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright asks for this form.
  feed: async ({}, provide) => {
    const feed: Feed = { url: "", body: calendar(event("1", "Sommerfest"), event("2", "Konzert")) };
    const server = createServer((_request, response) => {
      response.statusCode = feed.body === null ? 404 : 200;
      response.end(feed.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    feed.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/feed.ics`;
    await provide(feed);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  },
});

async function addSource(page: Page, name: string, url: string, unit = "Stadt › Musikschule") {
  await page.goto("/admin/sources/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("ICS-Link").fill(url);
  await page.getByRole("button", { name: /Zuständige Organisation/ }).click();
  await page.getByRole("option", { name: unit, exact: true }).click();
  await page.getByLabel("Kurzname").fill(name);
}

test("an editor tests a link, adds the source and sees its events", async ({ page, feed }) => {
  const name = newName();
  await logIn(page, "admin");
  await addSource(page, name, feed.url);

  await page.getByRole("button", { name: "Link testen" }).click();
  await expect(page.getByText("2 Veranstaltungen gefunden")).toBeVisible();
  await expect(page.getByText("Name des Kalenders: Stadtkalender")).toBeVisible();
  await expectAccessible(page);
  // The test keeps what was entered.
  await expect(page.getByLabel("ICS-Link")).toHaveValue(feed.url);

  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("keine Freigabe eingetragen")).toBeVisible();

  // The worker fetches a new source on its own; asking for it only saves the waiting time.
  await page.getByRole("button", { name: "Jetzt abrufen" }).click();
  await expect(page.getByText("Sommerfest")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("01.01.2099").first()).toBeVisible();
  await expect(page.getByText("2 gelesen, 2 neu")).toBeVisible();
  await expect(page.getByText("Quelle angelegt")).toBeVisible();
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.goto("/admin/sources");
  await expect(page.getByRole("link", { name })).toBeVisible();
});

test("the events of a source without an organisation can be found", async ({ page, feed }) => {
  const title = newName();
  feed.body = calendar(event("1", title));
  await logIn(page, "admin");
  await addSource(page, newName(), feed.url, "Keine");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Ohne Organisation", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Jetzt abrufen" }).click();
  await expect(page.getByText(title)).toBeVisible({ timeout: 20_000 });
  await expectAccessible(page);

  // Nothing is published without the permission.
  await page.getByRole("link", { name: "Einstellungen bearbeiten" }).click();
  await page.getByLabel("Freigabe zur Veröffentlichung").fill("Mail vom 1. Januar");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("link", { name: "Veranstaltungen ohne Organisation ansehen" }).click();
  await expect(page).toHaveURL("/admin/events?show=without-unit");
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("link", { name: title })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expectAccessible(page);
});

test("a link that does not work is explained", async ({ page, feed }) => {
  feed.body = null;
  await logIn(page, "admin");
  await addSource(page, newName(), feed.url);

  await page.getByRole("button", { name: "Link testen" }).click();
  await expect(page.getByText("Der Link funktioniert nicht.")).toBeVisible();
  await expect(page.getByText("nicht geliefert (Status 404)")).toBeVisible();

  await page.getByLabel("Zeitzone").fill("Mitteleuropa");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Diese Angabe ist nicht gültig.")).toBeVisible();
  await expect(page.getByLabel("ICS-Link")).toHaveValue(feed.url);
});

test("vanished events are kept until somebody agrees", async ({ page, feed }) => {
  await logIn(page, "admin");
  await addSource(page, newName(), feed.url);
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Jetzt abrufen" }).click();
  await expect(page.getByText("2 gelesen, 2 neu")).toBeVisible({ timeout: 20_000 });

  feed.body = calendar();
  await page.getByRole("button", { name: "Jetzt abrufen" }).click();
  const accept = page.getByRole("button", { name: "2 Veranstaltungen entfernen" });
  await expect(accept).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Sommerfest")).toBeVisible();
  await expectAccessible(page);

  await accept.click();
  await expect(page.getByText("enthält noch keine Veranstaltungen")).toBeVisible({
    timeout: 20_000,
  });
  await expect(accept).toBeHidden();
  await expect(page.getByText("Entfernen von Veranstaltungen bestätigt")).toBeVisible();
});

test("a source is changed, paused and deleted", async ({ page, feed }) => {
  const name = newName();
  await logIn(page, "admin");
  await addSource(page, name, feed.url);
  await page.getByRole("button", { name: "Speichern" }).click();

  await page.getByRole("link", { name: "Einstellungen bearbeiten" }).click();
  await page.getByLabel("Freigabe zur Veröffentlichung").fill("Mail der Stadt vom 1. Januar");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geändert: Freigabe zur Veröffentlichung")).toBeVisible();
  await expect(page.getByText("keine Freigabe eingetragen")).toBeHidden();

  await page.getByRole("button", { name: "Pausieren" }).click();
  await expect(page.getByText("nicht mehr von selbst abgerufen")).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortsetzen" })).toBeVisible();

  await page.getByRole("button", { name: "Quelle löschen" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.getByRole("button", { name: "Quelle löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL("/admin/sources");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
