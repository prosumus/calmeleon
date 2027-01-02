import { expect, type Locator } from "@playwright/test";

/**
 * Chooses the only option that is left after typing into a field with a search. By keyboard,
 * because the list moves while it gets shorter, and it closes when a click makes the page scroll.
 */
export async function searchAndChoose(field: Locator, typed: string, option: string) {
  const page = field.page();
  await field.click();
  // While the list is open, everything else is hidden from roles, also the field.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(typed);
  await expect(page.getByRole("option")).toHaveText([option]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(option);
}
