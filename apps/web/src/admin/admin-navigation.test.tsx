import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { AdminNavigation } from "./admin-navigation.tsx";

const pathname = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

function links(path: string, isAdmin: boolean): string[] {
  pathname.current = path;
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      <AdminNavigation isAdmin={isAdmin} />
    </NextIntlClientProvider>,
  );
  return html.match(/<a [^>]*>/g) ?? [];
}

const target = (link: string) => /href="([^"]*)"/.exec(link)?.[1];

function currentLinks(path: string): (string | undefined)[] {
  const all = links(path, true);
  expect(all).toHaveLength(Object.keys(messages.admin.areas).length);
  return all.filter((link) => link.includes('aria-current="page"')).map(target);
}

test("marks the area of a page and of the pages below it", () => {
  expect(currentLinks("/admin/sources")).toEqual(["/admin/sources"]);
  expect(currentLinks("/admin/sources/42")).toEqual(["/admin/sources"]);
});

test("marks nothing on the overview", () => {
  expect(currentLinks("/admin")).toEqual([]);
});

test("leaves out what only admins may do", () => {
  const targets = links("/admin", false).map(target);

  expect(targets).toContain("/admin/sources");
  expect(targets).not.toContain("/admin/users");
  expect(targets).not.toContain("/admin/rules");
});
