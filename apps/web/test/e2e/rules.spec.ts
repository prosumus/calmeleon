import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

import { logIn } from "./log-in.ts";

// Only the first test changes the rules in use. It leaves the events of the other tests alone.

const formOf = (page: Page) => page.getByRole("region", { name: "Regel bearbeiten" });
const listOf = (page: Page) => page.getByRole("navigation", { name: "Liste der Regeln" });
const namesIn = (page: Page) => listOf(page).getByRole("listitem");
const addRule = (page: Page, section: string) =>
  page.getByRole("button", { name: `Regel hinzufügen: ${section}` }).click();

/** Chooses from the list with this label. */
async function choose(within: Locator, label: string, option: string, index = 0) {
  // The name of the button is the current choice, followed by the label.
  await within
    .getByRole("button", { name: new RegExp(`${label}$`) })
    .nth(index)
    .click();
  await within.page().getByRole("option", { name: option, exact: true }).click();
  // The list fades out, and the next one could have the same options.
  await expect(within.page().getByRole("option")).toHaveCount(0);
}

async function nameRule(page: Page, name: string) {
  // A new rule has the focus in its name.
  await expect(formOf(page).getByLabel("Name der Regel")).toBeFocused();
  await page.keyboard.type(name);
}

async function importYaml(page: Page, text: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "YAML-Datei einlesen" }).click();
  await (
    await chooser
  ).setFiles({ name: "regeln.yaml", mimeType: "text/yaml", buffer: Buffer.from(text) });
}

const threeRules = `version: 1
filter:
  - { name: Eins, when: { title: { contains: a } }, action: drop }
  - { name: Zwei, when: { title: { contains: b } }, action: drop }
  - { name: Drei, when: { any: [{ title: { contains: c } }, { url: { exists: false } }] }, action: drop }
`;

test("an admin builds a rule, sees what it changes, puts it into use and goes back", async ({
  page,
}) => {
  await logIn(page, "admin", "/admin/rules");
  const save = page.getByRole("button", { name: "Speichern und Vorschau zeigen" });
  await expect(page.getByText("Es gibt nichts zu speichern.")).toBeVisible();
  const original = await page.getByText(/Kopie von Version \d+/).textContent();

  await addRule(page, "Filtern");
  await nameRule(page, "Interne Termine");
  await expect(namesIn(page).filter({ hasText: "Interne Termine" })).toContainText("Fehler");
  await expect(save).toBeDisabled();
  await choose(formOf(page), "Vergleich", "enthält das Wort");
  await formOf(page).getByLabel("Gesuchter Text").pressSequentially("intern");
  await save.click();

  const preview = page.getByRole("region", { name: "Vorschau" });
  await expect(preview.getByText("1 Veranstaltung verschwindet")).toBeVisible();
  await expect(preview).toContainText("Workshop intern Montag, 15. Februar 2027");
  await expect(preview).not.toContainText("Winterfest");
  // For some seconds React Aria still announces the pressed button, in a hidden element.
  const accessibility = new AxeBuilder({ page }).exclude("[data-live-announcer]");
  expect((await accessibility.analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "In Kraft setzen" }).click();
  await expect(page.getByText("Diese Version ist in Kraft.")).toBeVisible();

  await page.getByRole("link", { name: "Alle Versionen" }).click();
  await expect(namesIn(page).filter({ hasText: "Interne Termine" })).toBeVisible();
  const version = /Version \d+/.exec(original!)![0];
  await page.getByRole("link", { name: version, exact: true }).click();
  await expect(preview.getByText("1 Veranstaltung kommt hinzu")).toBeVisible();
  await page.getByRole("button", { name: "In Kraft setzen" }).click();
  await expect(page.getByText("Diese Version ist in Kraft.")).toBeVisible();
});

test("rules for every section can be built without writing YAML", async ({ page }) => {
  await logIn(page, "admin", "/admin/rules");
  const form = formOf(page);
  const yaml = form.locator("pre");

  await addRule(page, "Bereinigen");
  await nameRule(page, "Vorsatz");
  await choose(form, "Quelle", "Rathaus");
  await form.getByLabel("Zu ersetzendes Muster").pressSequentially("^Rathaus: ");
  await form.getByText("So wird die Regel gespeichert").click();
  await expect(yaml).toContainText('title:\n          replace: "^Rathaus: "\n          with: ""');
  await expect(yaml).toContainText("source:\n        equals: rathaus");

  await addRule(page, "Zuordnen");
  await nameRule(page, "Musik");
  await form.getByLabel("Gesuchter Text").pressSequentially("musik");
  await choose(form, "Organisation", "Stadt › Musikschule");
  await expect(yaml).toContainText("unit: stadt/musikschule");
  await choose(form, "Art der Zuordnung", "Ergebnis eines Ausdrucks");
  await expect(form.getByLabel("CEL-Ausdruck für die Organisation")).toHaveValue(
    '"stadt/musikschule"',
  );

  await addRule(page, "Dubletten");
  await nameRule(page, "Gleich");
  await choose(form, "Ergebnis", "Zusammenführen");
  await choose(form, "Vergleich: Ortsangabe", "ist gleich");
  await choose(form, "Vergleich: Ort", "ist gleich");
  await form.getByText("Zahlen müssen gleich sein").click();
  await expect(form.getByText("muss gleiche Zahlen verlangen")).toBeVisible();
  await form.getByText("Zahlen müssen gleich sein").click();
  const similarity = form.getByRole("textbox", { name: "Mindestähnlichkeit: Titel" });
  await similarity.fill("85");
  await similarity.blur();
  await expect(yaml).toContainText("similarity: 0.85");
  await expect(yaml).toContainText("location: equal");
  await expect(yaml).toContainText("place: equal");
  await expect(namesIn(page).getByText("Fehler")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Speichern und Vorschau zeigen" })).toBeEnabled();
});

test("an expression is checked while typing and keeps the focus", async ({ page }) => {
  await logIn(page, "admin", "/admin/rules");
  await addRule(page, "Filtern");
  const form = formOf(page);
  await choose(form, "Feld", "Eigener Ausdruck");
  const expression = form.getByLabel("CEL-Ausdruck der Bedingung");
  await expression.pressSequentially("titel == ");
  await expect(expression).toBeFocused();
  await expect(form.getByText("unvollständig oder falsch geschrieben")).toBeVisible();
  await expression.pressSequentially("organizer");
  await expect(form.getByText("Dieses Feld gibt es nicht. Stelle: titel")).toBeVisible();

  await expression.fill(" == organizer");
  await expression.press("Home");
  await form.getByRole("button", { name: "Titel", exact: true }).click();
  await expect(expression).toHaveValue("title == organizer");
  await expect(namesIn(page).getByText("Fehler")).toHaveCount(0);
});

test("a condition can name any ICS property", async ({ page }) => {
  await logIn(page, "admin", "/admin/rules");
  await addRule(page, "Filtern");
  const form = formOf(page);
  await choose(form, "Feld", "Anderes ICS-Feld");
  await expect(form.getByText("Name eines ICS-Feldes eingeben")).toBeVisible();
  const name = form.getByLabel("Name des ICS-Feldes");
  await name.pressSequentially("X-SCRATCH");
  await expect(name).toBeFocused();
  await form.getByLabel("Gesuchter Text").pressSequentially("intern");
  await form.getByText("So wird die Regel gespeichert").click();
  await expect(form.locator("pre")).toContainText("name: X-SCRATCH\n        contains: intern");
  await expect(namesIn(page).getByText("Fehler")).toHaveCount(0);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(form.getByLabel("Gesuchter Text")).toHaveValue("");
  await expect(name).toHaveValue("X-SCRATCH");
});

test("rules and conditions can be moved with the mouse and the keyboard, and undone", async ({
  page,
}) => {
  await logIn(page, "admin", "/admin/rules");
  await importYaml(page, threeRules);
  await expect(page.getByText("regeln.yaml wurde eingelesen.")).toBeVisible();
  await expect(namesIn(page)).toHaveText(["Eins", "Zwei", "Drei"]);

  await page.getByRole("button", { name: "Regel nach unten" }).click();
  await expect(namesIn(page)).toHaveText(["Zwei", "Eins", "Drei"]);
  await page.keyboard.press("Enter");
  await expect(namesIn(page)).toHaveText(["Zwei", "Drei", "Eins"]);
  // The button for down is disabled now, so the focus goes to the other one.
  await expect(page.getByRole("button", { name: "Regel nach oben" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(namesIn(page)).toHaveText(["Zwei", "Eins", "Drei"]);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(namesIn(page)).toHaveText(["Zwei", "Drei", "Eins"]);

  await listOf(page).getByRole("button", { name: "Drei" }).click();
  const form = formOf(page);
  const handles = form.getByRole("button", { name: /^Verschieben/ });
  const fields = form.getByRole("button", { name: "Feld" });
  await handles.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(fields).toContainText(["Link", "Titel"]);
  await expect(handles.nth(1)).toBeFocused();
  await handles.first().dragTo(form.getByLabel("Gesuchter Text"));
  await expect(fields).toContainText(["Titel", "Link"]);
});

test("rules go to a file and back unchanged, and a faulty file is refused", async ({ page }) => {
  await logIn(page, "admin", "/admin/rules");
  await importYaml(page, threeRules.replace("title: { contains: b }", "titel: { contains: b }"));
  await expect(page.getByText("Zeile 4, Spalte 27: Diese Angabe ist unbekannt.")).toBeVisible();

  const exportFile = async () => {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Als YAML herunterladen" }).click();
    return readFile(await (await download).path(), "utf8");
  };
  await importYaml(page, threeRules);
  await expect(namesIn(page)).toHaveText(["Eins", "Zwei", "Drei"]);
  const exported = await exportFile();
  expect(exported).toContain("name: Eins");
  await importYaml(page, exported);
  expect(await exportFile()).toBe(exported);
});

test("asks before unsaved changes are lost", async ({ page }) => {
  await logIn(page, "admin", "/admin/rules");
  await addRule(page, "Filtern");
  const sources = page.getByRole("link", { name: "Quellen" });
  page.once("dialog", (dialog) => void dialog.dismiss());
  await sources.click();
  await expect(namesIn(page).filter({ hasText: "Neue Regel" })).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await sources.click();
  await expect(page).toHaveURL("/admin/sources");
});
