import type { Page } from "@playwright/test";

export const TILES = "https://tiles.openfreemap.org/**";

/** A map without tiles and letters. The tests must not depend on a foreign server. */
export async function replaceTiles(page: Page) {
  await page.route(TILES, (route) =>
    route.request().url().includes("/styles/")
      ? route.fulfill({
          json: {
            version: 8,
            glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            sources: {},
            layers: [
              { id: "background", type: "background", paint: { "background-color": "#eeeeee" } },
            ],
          },
        })
      : route.fulfill({ body: "" }),
  );
}
