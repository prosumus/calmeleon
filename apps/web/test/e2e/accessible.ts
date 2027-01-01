import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Checks the page as it is now. */
export async function expectAccessible(page: Page): Promise<void> {
  // Next.js replaces the title shortly after the page when an action has refreshed it.
  await expect(page).toHaveTitle(/./);
  // Something that is fading in has too little contrast for a moment. Spinners never end.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity)
        .map(({ finished }) => finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    // React Aria announces buttons that are busy here, by reference to them. An announcement stays
    // for some seconds, also when the button is gone already.
    .exclude("[data-live-announcer]")
    .analyze();
  expect(violations).toEqual([]);
}
