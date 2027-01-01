import type { User } from "@calmeleon/db";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { UserList } from "./user-list.tsx";
import { UserRights } from "./user-rights.tsx";

vi.mock("./actions.ts", () => ({
  changeRoleAction: vi.fn(),
  grantRightAction: vi.fn(),
  withdrawRightAction: vi.fn(),
}));

const texts = messages.admin.areas.users;
const units = new Map([
  ["city", "Stadt"],
  ["music", "Stadt › Musikschule"],
]);

const user = (changes: Partial<User> = {}): User => ({
  id: "1",
  name: "Ada",
  email: "ada@example.org",
  emailVerified: true,
  image: null,
  role: "user",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...changes,
});

const render = (children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      {children}
    </NextIntlClientProvider>,
  );

describe("the list of users", () => {
  const entry = (changes: Partial<User>, unitIds: string[]) =>
    render(<UserList users={[{ user: user(changes), unitIds }]} units={units} />);

  test("links to each user and names the units", () => {
    const html = entry({}, ["music"]);

    expect(html).toMatch(/<a [^>]*href="\/admin\/users\/1"[^>]*>Ada<\/a>/);
    expect(html).toContain("ada@example.org");
    expect(html).toContain("Stadt › Musikschule");
    expect(html).not.toContain(texts.noRights);
  });

  test("marks admins and people without rights", () => {
    expect(entry({}, [])).toContain(texts.noRights);
    const admin = entry({ role: "admin" }, []);
    expect(admin).toContain(">Admin<");
    expect(admin).not.toContain(texts.noRights);
  });
});

describe("the rights of a user", () => {
  const page = (unitIds: string[], changes: Partial<User> = {}, isSelf = false) =>
    render(<UserRights user={user(changes)} unitIds={unitIds} units={units} isSelf={isSelf} />);

  test("can be withdrawn where they exist and given where they do not", () => {
    const html = page(["music"]);

    expect(html).toContain('aria-label="Stadt › Musikschule entziehen"');
    expect(html).not.toContain('aria-label="Stadt entziehen"');
    expect(html).toContain(texts.rights.grant);
    expect(html).toContain(texts.rights.description);
  });

  test("say when there are none, and when nothing is left to give", () => {
    expect(page([])).toContain(texts.rights.empty);
    const all = page(["city", "music"]);
    expect(all).toContain(texts.rights.noUnits);
    expect(all).not.toContain(texts.rights.grant);
  });

  test("explain what they mean for an admin", () => {
    const html = page([], { role: "admin" });

    expect(html).toContain(texts.rights.adminDescription);
    expect(html).toContain(texts.role.demote);
  });

  test("offer the change of the role, except for oneself", () => {
    expect(page([])).toContain(texts.role.promote);
    const own = page([], { role: "admin" }, true);
    expect(own).toContain(texts.role.own);
    expect(own).not.toContain(texts.role.demote);
  });
});
