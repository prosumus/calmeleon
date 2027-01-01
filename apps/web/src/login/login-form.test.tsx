import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { LinkLogin } from "./link-login.tsx";
import { ChangePasswordForm, LinkForm, LoginForm, SetupForm } from "./login-form.tsx";

vi.mock("./actions.ts", () => ({
  changePasswordAction: vi.fn(),
  logInAction: vi.fn(),
  setPasswordAction: vi.fn(),
  setUpAction: vi.fn(),
}));

const render = (children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      {children}
    </NextIntlClientProvider>,
  );
/** The fields of a form, as "name" or "name=value", with their kind. */
const fields = (html: string) =>
  [...html.matchAll(/<input[^>]*>/g)].map(([input]) => {
    const attribute = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1];
    const value = attribute("value");
    return `${attribute("type")} ${attribute("name")}${value ? `=${value}` : ""}`;
  });

test("each form asks for what its action needs", () => {
  expect(fields(render(<LoginForm next="/admin/units" />))).toEqual([
    "hidden next=/admin/units",
    "text username",
    "password password",
  ]);
  expect(fields(render(<SetupForm username="admin" next="/admin" />))).toEqual([
    "hidden next=/admin",
    "password code",
    "text username=admin",
    "password password",
    "password repeat",
  ]);
  expect(fields(render(<LinkForm username="ada" secret="abc" />))).toEqual([
    "hidden secret=abc",
    "text username=ada",
    "password password",
    "password repeat",
  ]);
  expect(fields(render(<ChangePasswordForm username="ada" />))).toEqual([
    "text username=ada",
    "password current",
    "password password",
    "password repeat",
  ]);
});

test("the server shows nothing for a link, because it does not get the secret", () => {
  expect(render(<LinkLogin />)).toBe("");
});
