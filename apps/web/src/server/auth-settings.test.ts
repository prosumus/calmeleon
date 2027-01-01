import { expect, test } from "vitest";

import { readAuthSettings } from "./auth-settings.ts";

const env = {
  APP_URL: "https://calendar.example.org/",
  AUTH_SECRET: "x".repeat(32),
  SETUP_CODE: "y".repeat(16),
};

test("reads the settings", () => {
  expect(readAuthSettings(env)).toEqual({
    appUrl: "https://calendar.example.org",
    secret: env.AUTH_SECRET,
    setupCode: env.SETUP_CODE,
  });
});

test("the setup code can be missing", () => {
  expect(readAuthSettings({ ...env, SETUP_CODE: "" })).toMatchObject({ setupCode: null });
});

test.each([{}, { APP_URL: "https://calendar.example.org", AUTH_SECRET: "" }])(
  "there is no login without a secret: %o",
  (none) => {
    expect(readAuthSettings(none)).toBeNull();
  },
);

test("names what is missing or wrong without repeating values", () => {
  expect(() =>
    readAuthSettings({ APP_URL: "calendar", AUTH_SECRET: "too-short", SETUP_CODE: "1234" }),
  ).toThrow(/^Missing or invalid settings for the login: APP_URL, AUTH_SECRET, SETUP_CODE$/);
  expect(() => readAuthSettings({ SETUP_CODE: env.SETUP_CODE })).toThrow("APP_URL, AUTH_SECRET");
});
