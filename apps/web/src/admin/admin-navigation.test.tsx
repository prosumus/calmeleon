import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { AdminNavigation } from "./admin-navigation.tsx";

const pathname = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

function currentLinks(path: string): (string | undefined)[] {
  pathname.current = path;
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      <AdminNavigation />
    </NextIntlClientProvider>,
  );
  const links = html.match(/<a [^>]*>/g) ?? [];
  expect(links).toHaveLength(Object.keys(messages.admin.areas).length);
  return links
    .filter((link) => link.includes('aria-current="page"'))
    .map((link) => /href="([^"]*)"/.exec(link)?.[1]);
}

test("marks the area of a page and of the pages below it", () => {
  expect(currentLinks("/admin/sources")).toEqual(["/admin/sources"]);
  expect(currentLinks("/admin/sources/42")).toEqual(["/admin/sources"]);
});

test("marks nothing on the overview", () => {
  expect(currentLinks("/admin")).toEqual([]);
});
