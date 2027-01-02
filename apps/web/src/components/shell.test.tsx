import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { AreaPlaceholder } from "../admin/area-page.tsx";
import { ClientRouter } from "./client-router.tsx";
import { PageHeader } from "./page-header.tsx";
import { SiteHeader } from "./site-header.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const render = (children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      <ClientRouter>{children}</ClientRouter>
    </NextIntlClientProvider>,
  );

test("the site header links to the calendar and the administration", () => {
  const html = render(<SiteHeader />);

  expect(html).toMatch(/<svg [^>]*role="img" aria-label="calmeleon"/);
  expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Kalender<\/a>/);
  expect(html).toMatch(/<a [^>]*href="\/admin"[^>]*>Verwaltung<\/a>/);
});

test("a page header without a description has only the heading", () => {
  expect(render(<PageHeader title="Quellen" />)).not.toContain("<p");
});

test("the placeholder names its area and says that it is not available", () => {
  const html = render(<AreaPlaceholder area="sources" />);

  expect(html).toMatch(/<h1[^>]*>Quellen<\/h1>/);
  expect(html).toContain("ICS-Links verwalten und abrufen");
  expect(html).toContain("Dieser Bereich ist noch nicht verfügbar.");
});
