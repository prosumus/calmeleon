import { expect, type Page, test } from "@playwright/test";

import { expectAccessible } from "./accessible.ts";
import { logIn, newName } from "./log-in.ts";

async function create(page: Page, name: string) {
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Anlegen" }) });
  await form.getByLabel("Name", { exact: true }).fill(name);
  await form.getByLabel("Kurzname").fill(name.toLowerCase());
  await form.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}

test("an admin builds a tree, moves a part of it and deletes it", async ({ page }) => {
  const [root, unit, sibling] = [newName(), newName(), newName()];
  await logIn(page, "admin", "/admin/units");
  await create(page, root);
  await create(page, unit);
  await expect(page.getByText(`Gehört zu ${root}`)).toBeVisible();
  await page.goto("/admin/units");
  await page.getByRole("link", { name: root }).click();
  await expect(page.getByRole("heading", { level: 1, name: root })).toBeVisible();
  await create(page, sibling);
  await expectAccessible(page);

  await page.getByRole("button", { name: /Neuer Platz/ }).click();
  await page.getByRole("option", { name: `${root} › ${unit}` }).click();
  await page.getByRole("button", { name: "Verschieben" }).click();
  await expect(page.getByText(`Gehört zu ${root} › ${unit}`)).toBeVisible();
  await expect(page.getByText("Organisation verschoben")).toBeVisible();

  const rename = page
    .locator("form")
    .filter({ has: page.getByLabel("Kurzname") })
    .filter({ has: page.getByRole("button", { name: "Speichern" }) });
  await rename.getByLabel("Name", { exact: true }).fill(`${sibling} neu`);
  await rename.getByRole("button", { name: "Speichern" }).click();
  await expect(rename.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: `${sibling} neu` })).toBeVisible();

  const address = page.locator("form").filter({ has: page.getByLabel("Koordinaten") });
  await address.getByLabel("Adresse").fill("Markt 1, 12345 Musterstadt");
  await address.getByLabel("Koordinaten").fill("50.5, 11.25");
  await address.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Adresse oder Kontakt der Organisation geändert")).toBeVisible();
  await page.reload();
  await expect(address.getByLabel("Koordinaten")).toHaveValue("50.5, 11.25");

  // A unit with something below it stays.
  await page.goto("/admin/units");
  await page.getByRole("link", { name: unit }).click();
  await page.getByRole("button", { name: "Organisation löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByText("Die Organisation hat noch Untereinheiten")).toBeVisible();

  await page.getByRole("link", { name: `${sibling} neu` }).click();
  // The page before has the same buttons.
  await expect(page.getByRole("heading", { level: 1, name: `${sibling} neu` })).toBeVisible();
  await page.getByRole("button", { name: "Organisation löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL("/admin/units");
  await expect(page.getByRole("link", { name: `${sibling} neu` })).toHaveCount(0);

  await page.goto("/admin/audit-log");
  await expect(page.getByText(`Organisation gelöscht: ${sibling} neu`)).toBeVisible();
});

test("an editor sees and changes only the own units", async ({ browser, page }) => {
  const name = newName();
  const editor = await (await browser.newContext()).newPage();
  await logIn(editor, name);
  await logIn(page, "admin", "/admin/users");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: /Organisation/ }).click();
  await page.getByRole("option", { name: "Stadt › Musikschule" }).click();
  await page.getByRole("button", { name: "Recht geben" }).click();
  await expect(page.getByRole("button", { name: /entziehen$/ }).first()).toBeVisible();

  await editor.goto("/admin/units");
  const main = editor.getByRole("main");
  await expect(main.getByRole("link")).toHaveText(["Stadt › Musikschule"]);
  await expect(editor.getByRole("button", { name: "Anlegen" })).toHaveCount(0);
  await main.getByRole("link").click();
  await expect(editor.getByLabel("Kurzname").first()).toBeVisible();
  await expect(editor.getByLabel("Koordinaten")).toBeVisible();
  await expect(editor.getByRole("button", { name: "Verschieben" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Organisation löschen" })).toHaveCount(0);

  await editor.goto("/admin/audit-log");
  await expect(editor.getByText("Dieser Bereich ist Admins vorbehalten.")).toBeVisible();
});
