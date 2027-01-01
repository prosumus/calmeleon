import type { ApiToken } from "@calmeleon/db";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { formats } from "../../i18n/formats.ts";
import { CreateToken } from "./create-token.tsx";
import { TokenList } from "./token-list.tsx";

vi.mock("./actions.ts", () => ({ createTokenAction: vi.fn(), revokeTokenAction: vi.fn() }));

const texts = messages.admin.areas["api-tokens"];
const now = new Date("2027-02-01T12:00:00Z");

const token = (changes: Partial<ApiToken> = {}): ApiToken => ({
  id: "1",
  userId: "ada",
  name: "Webseite",
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  createdAt: new Date("2027-01-15T12:00:00Z"),
  updatedAt: new Date("2027-01-15T12:00:00Z"),
  ...changes,
});

const render = (children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={messages}
      formats={formats}
      timeZone="Europe/Berlin"
    >
      {children}
    </NextIntlClientProvider>,
  );
const list = (changes: Partial<ApiToken> = {}) =>
  render(<TokenList tokens={[token(changes)]} now={now} />);
const revokeButton = 'aria-label="Webseite widerrufen"';

test("a valid token shows its dates and can be revoked", () => {
  const unused = list();
  expect(unused).toContain("Erstellt am 15.01.2027");
  expect(unused).toContain(texts.list.neverExpires);
  expect(unused).toContain(texts.list.neverUsed);
  expect(unused).toContain(revokeButton);

  const used = list({ expiresAt: new Date("2027-03-01T12:00:00Z"), lastUsedAt: now });
  expect(used).toContain("Gültig bis 01.03.2027");
  expect(used).toContain("Zuletzt verwendet am 01.02.2027");
  expect(used).toContain(revokeButton);
});

test.each([
  [{ revokedAt: now }, texts.list.revoked],
  [{ expiresAt: now }, texts.list.expired],
])("a token that has ended cannot be revoked: %o", (changes, label) => {
  const html = list(changes);

  expect(html).toContain(`>${label}<`);
  expect(html).not.toContain(revokeButton);
});

test("the owners are named if they are known", () => {
  const owners = new Map([["ada", "Ada"]]);

  expect(render(<TokenList tokens={[token()]} owners={owners} now={now} />)).toContain(
    "Gehört Ada",
  );
  expect(list()).not.toContain("Gehört");
});

test("an empty list says so", () => {
  expect(render(<TokenList tokens={[]} now={now} />)).toContain(texts.list.empty);
});

test("the form offers the validities and shows no token yet", () => {
  const html = render(<CreateToken />);

  for (const label of ["30 Tage", "90 Tage", "365 Tage", texts.create.unlimited]) {
    expect(html).toContain(label);
  }
  expect(html).not.toContain(texts.created.title);
});
