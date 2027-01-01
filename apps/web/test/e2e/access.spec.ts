import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { PASSWORD } from "../support/login-environment.ts";
import { fillIn, logIn, newName } from "./log-in.ts";

async function expectAccessible(page: Page) {
  // After a server action, React replaces the title and is without one for a moment.
  await expect(page).toHaveTitle(/./);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

test("an admin gives and withdraws the right on an organisation", async ({ browser, page }) => {
  const name = newName();
  const editor = await (await browser.newContext()).newPage();
  await logIn(editor, name);
  const noRights = editor.getByText("Ihnen ist noch keine Organisation zugeteilt.");
  await expect(noRights).toBeVisible();

  await logIn(page, "admin", "/admin/users");
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: /Organisation/ }).click();
  await page.getByRole("option", { name: "Stadt › Musikschule" }).click();
  await page.getByRole("button", { name: "Recht geben" }).click();
  const withdraw = page.getByRole("button", { name: "Stadt › Musikschule entziehen" });
  await expect(withdraw).toBeVisible();
  await expectAccessible(page);
  await editor.reload();
  await expect(noRights).toBeHidden();

  await withdraw.click();
  await expect(page.getByText("Es ist keine Organisation zugeteilt.")).toBeVisible();
  await editor.reload();
  await expect(noRights).toBeVisible();
});

test("an admin makes somebody else an admin, but cannot change the own role", async ({
  browser,
  page,
}) => {
  const name = newName();
  const other = await (await browser.newContext()).newPage();
  await logIn(other, name);
  await expect(other.getByRole("link", { name: "Regeln" })).toHaveCount(0);

  await logIn(page, "admin", "/admin/users");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Zum Admin machen" }).click();
  await expect(page.getByRole("button", { name: "Adminrechte entziehen" })).toBeVisible();
  await other.reload();
  await expect(other.getByRole("link", { name: "Regeln" }).first()).toBeVisible();

  await page.goto("/admin/users");
  await page.getByRole("main").getByRole("link", { name: "admin", exact: true }).click();
  await expect(page.getByText("kann nur ein anderer Admin ändern")).toBeVisible();
});

test("an admin creates a user, who chooses the password with a link", async ({ browser, page }) => {
  const username = newName();
  await logIn(page, "admin", "/admin/users");
  await fillIn(page, { Name: "Ada Lovelace", Benutzername: username });
  await page.getByRole("button", { name: "Benutzer anlegen" }).click();
  const link = page.getByLabel("Link zum Festlegen des Kennworts");
  await expect(link).toHaveValue(/\/login\/password#/);
  await expectAccessible(page);

  const user = await (await browser.newContext()).newPage();
  await user.goto(await link.inputValue());
  await expect(user.getByLabel("Benutzername")).toHaveValue(username);
  await expectAccessible(user);
  const submit = user.getByRole("button", { name: "Kennwort festlegen und anmelden" });
  await fillIn(user, { "Neues Kennwort": PASSWORD, "Neues Kennwort wiederholen": "another one" });
  await submit.click();
  await expect(user.getByText("stimmen nicht überein")).toBeVisible();
  await fillIn(user, { "Neues Kennwort": PASSWORD, "Neues Kennwort wiederholen": PASSWORD });
  await submit.click();
  await expect(user.getByText("Angemeldet als Ada Lovelace")).toBeVisible();

  await page.goto("/admin/users");
  await page
    .getByRole("listitem")
    .filter({ hasText: username })
    .getByRole("link", { name: "Ada Lovelace" })
    .click();
  await page.getByRole("button", { name: "Zugang sperren" }).click();
  await expect(page.getByRole("button", { name: "Sperre aufheben" })).toBeVisible();
  await user.reload();
  await expect(user).toHaveURL("/login");
  await fillIn(user, { Benutzername: username, Kennwort: PASSWORD });
  await user.getByRole("button", { name: "Anmelden" }).click();
  await expect(user.getByText("Ihr Zugang ist gesperrt.")).toBeVisible();
  await expect(user.getByLabel("Benutzername")).toHaveValue(username);
  await expectAccessible(user);
});

test("a user changes the own password", async ({ page }) => {
  await logIn(page, newName());
  await page.getByRole("link", { name: "Kennwort ändern" }).click();
  await fillIn(page, {
    "Bisheriges Kennwort": PASSWORD,
    "Neues Kennwort": "another password",
    "Neues Kennwort wiederholen": "another password",
  });
  await page.getByRole("button", { name: "Kennwort ändern" }).click();

  await expect(page.getByText("Ihr Kennwort ist geändert.")).toBeVisible();
  await page.goto("/admin/sources");
  await expect(page).toHaveURL("/admin/sources");
});

test("an API token is shown once and can be revoked", async ({ page }) => {
  await logIn(page, newName(), "/admin/api-tokens");
  await page.getByLabel("Name").fill("Webseite");
  await page.getByRole("button", { name: "Erstellen" }).click();

  const secret = page.getByRole("status").getByLabel("API-Schlüssel");
  await expect(secret).toHaveValue(/^calmeleon_[\w-]{43}$/);
  await expect(page.getByText("Noch nie verwendet")).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(secret).toHaveCount(0);
  await page.getByRole("button", { name: "Webseite widerrufen" }).click();
  await expect(page.getByText("Widerrufen", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Webseite widerrufen" })).toHaveCount(0);
});

test("the logout closes the administration", async ({ page }) => {
  await logIn(page, newName(), "/admin/sources");

  await page.getByRole("button", { name: "Abmelden" }).click();

  await expect(page).toHaveURL("/");
  await page.goto("/admin/sources");
  await expect(page).toHaveURL("/login?next=%2Fadmin%2Fsources");
});
