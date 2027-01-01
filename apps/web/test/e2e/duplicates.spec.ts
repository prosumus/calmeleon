import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { logIn } from "./log-in.ts";

test("an admin decides about a pair and takes the decision back", async ({ page }) => {
  await logIn(page, "admin", "/admin/duplicates");
  const open = page.getByRole("region", { name: "Offene Paare" });
  const decided = page.getByRole("region", { name: "Entscheidungen" });
  const waiting = open.getByRole("listitem").filter({ hasText: "Sommerkonzert im Park" });
  const decision = decided.getByRole("listitem").filter({ hasText: "Sommerkonzert im Park" });
  await expect(waiting).toContainText("Sommerkonzert der Musikschule im Park");
  await expect(waiting).toContainText("Dienstag, 1. Juni 2027");
  await expect(waiting).toContainText("Stadt › Musikschule");
  await expect(waiting).toContainText("Die Regel „Ähnliche Titel“ verlangt eine Prüfung.");

  await waiting.getByRole("button", { name: /^Dieselbe Veranstaltung/ }).click();
  await expect(decision).toContainText("Dieselbe Veranstaltung");
  await expect(waiting).toHaveCount(0);
  // While Next.js renders the page again, the title can be missing for a moment.
  await expect(page).toHaveTitle(/Dubletten/);
  // For some seconds React Aria still announces the button that is gone, in a hidden element.
  const accessibility = new AxeBuilder({ page }).exclude("[data-live-announcer]");
  expect((await accessibility.analyze()).violations).toEqual([]);

  await decision.getByRole("button", { name: /zurücknehmen$/ }).click();
  await expect(waiting).toBeVisible();
  await expect(decision).toHaveCount(0);
});
