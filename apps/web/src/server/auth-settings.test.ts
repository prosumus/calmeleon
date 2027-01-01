import { expect, test } from "vitest";

import { readAuthSettings } from "./auth-settings.ts";

const env = {
  APP_URL: "https://calendar.example.org/",
  AUTH_SECRET: "x".repeat(32),
  OIDC_ISSUER: "https://login.example.org/realms/staff/",
  OIDC_CLIENT_ID: "calmeleon",
  OIDC_CLIENT_SECRET: "client-secret",
};

test("reads the required settings and fills in the others", () => {
  expect(readAuthSettings(env)).toEqual({
    appUrl: "https://calendar.example.org",
    secret: env.AUTH_SECRET,
    issuer: "https://login.example.org/realms/staff",
    clientId: "calmeleon",
    clientSecret: "client-secret",
    scopes: ["openid", "email", "profile"],
    trustEmail: false,
    adminEmails: [],
  });
});

test("reads the optional settings", () => {
  expect(
    readAuthSettings({
      ...env,
      OIDC_SCOPES: "openid  email",
      OIDC_TRUST_EMAIL: "true",
      ADMIN_EMAILS: "Ada@Example.org, grace@example.org,",
    }),
  ).toMatchObject({
    scopes: ["openid", "email"],
    trustEmail: true,
    adminEmails: ["ada@example.org", "grace@example.org"],
  });
});

test.each([{}, { APP_URL: "https://calendar.example.org", OIDC_ISSUER: "" }])(
  "there is no login without a provider: %o",
  (none) => {
    expect(readAuthSettings(none)).toBeNull();
  },
);

test("names what is missing or wrong without repeating values", () => {
  const broken = { ...env, AUTH_SECRET: "too-short", OIDC_ISSUER: "login", OIDC_CLIENT_ID: "" };

  expect(() => readAuthSettings(broken)).toThrow(
    /^Missing or invalid settings for the login: AUTH_SECRET, OIDC_ISSUER, OIDC_CLIENT_ID$/,
  );
});
