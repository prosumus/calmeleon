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
  createUserAction: vi.fn(),
  grantRightAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  setLockedAction: vi.fn(),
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
  username: "ada.lovelace",
  email: "ada.lovelace@users.invalid",
  emailVerified: false,
  lockedAt: null,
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
  const entry = (changes: Partial<User>, unitIds: string[], hasPassword = true) =>
    render(<UserList users={[{ user: user(changes), unitIds, hasPassword }]} units={units} />);

  test("links to each user and names the units", () => {
    const html = entry({}, ["music"]);

    expect(html).toMatch(/<a [^>]*href="\/admin\/users\/1"[^>]*>Ada<\/a>/);
    expect(html).toContain("ada.lovelace");
    expect(html).not.toContain("users.invalid");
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

describe("the state of a user", () => {
  const entry = (changes: Partial<User>, hasPassword: boolean) =>
    render(<UserList users={[{ user: user(changes), unitIds: [], hasPassword }]} units={units} />);

  test("is shown in the list unless all is well", () => {
    expect(entry({}, true)).not.toContain(texts.noPassword);
    expect(entry({}, false)).toContain(texts.noPassword);
    const locked = entry({ lockedAt: new Date(0) }, false);
    expect(locked).toContain(texts.locked);
    expect(locked).not.toContain(texts.noPassword);
  });
});

describe("the rights of a user", () => {
  const page = (
    unitIds: string[],
    changes: Partial<User> = {},
    { isSelf = false, hasPassword = true } = {},
  ) =>
    render(
      <UserRights
        user={user(changes)}
        hasPassword={hasPassword}
        unitIds={unitIds}
        units={units}
        isSelf={isSelf}
      />,
    );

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
    const own = page([], { role: "admin" }, { isSelf: true });
    expect(own).toContain(texts.role.own);
    expect(own).not.toContain(texts.role.demote);
  });

  test("offer a new password and a lock, except for oneself", () => {
    const html = page([]);
    expect(html).toContain(texts.password.reset);
    expect(html).toContain(texts.lock.lock);
    expect(page([], {}, { hasPassword: false })).toContain(texts.password.newLink);

    const own = page([], {}, { isSelf: true });
    expect(own).not.toContain(texts.password.title);
    expect(own).not.toContain(texts.lock.lock);
  });

  test("offer a locked user only the end of the lock", () => {
    const html = page([], { lockedAt: new Date(0) });

    expect(html).toContain(texts.lock.unlock);
    expect(html).not.toContain(texts.password.reset);
  });
});
