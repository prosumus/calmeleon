import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the start page loads completely and is accessible", async ({ page }) => {
  const failedRequests: string[] = [];
  page.on("response", (response) => {
    if (!response.ok()) failedRequests.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("/", { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(failedRequests).toEqual([]);

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
});
