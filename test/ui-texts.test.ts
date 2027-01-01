import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import messages from "../apps/web/messages/de.json";

const root = fileURLToPath(new URL("..", import.meta.url));

describe("lint", () => {
  let eslint: ESLint;

  async function violations(code: string): Promise<(string | null)[]> {
    const [result] = await eslint.lintText(code, { filePath: "apps/web/app/page.tsx" });
    const messages = result?.messages ?? [];
    expect(messages.filter((message) => message.fatal)).toEqual([]);
    return messages
      .map(({ ruleId }) => ruleId)
      .filter(
        (ruleId) => ruleId === "i18next/no-literal-string" || ruleId === "no-restricted-syntax",
      );
  }

  beforeAll(async () => {
    eslint = new ESLint({ cwd: root });
    await violations(""); // Loading the configuration takes longer than a test may.
  }, 60_000);

  test.each([
    ["a text", "<p>Keine Termine</p>"],
    ["a text in an expression", '<p>{1 > 0 ? "Ja" : "Nein"}</p>'],
    ["a template string", "<p>{`Hallo Welt`}</p>"],
    ["a label", '<button aria-label="Löschen" />'],
    ["a placeholder", '<input placeholder="Suchen" />'],
    ["a title in an expression", '<Card title={"Termine"} />'],
  ])("refuses %s outside the message file", async (_name, jsx) => {
    expect(await violations(`export const element = ${jsx};`)).toContain(
      "i18next/no-literal-string",
    );
  });

  test.each([
    ["fixed metadata", 'export const metadata = { title: "Termine" };'],
    ["toLocaleDateString", "export const f = (d: Date) => d.toLocaleDateString();"],
    ["toLocaleString", "export const f = (n: number) => n.toLocaleString();"],
    ["Intl", 'export const f = new Intl.NumberFormat("de");'],
  ])("refuses %s", async (_name, code) => {
    expect(await violations(code)).toEqual(["no-restricted-syntax"]);
  });

  test.each([
    ["a message", '<p title={t("title")}>{t("text")}</p>'],
    ["technical attributes", '<a href="/admin" className="text-muted" target="_blank" />'],
    ["a class name in an expression", '<p className={1 > 0 ? "font-bold" : "font-normal"} />'],
  ])("allows %s", async (_name, jsx) => {
    const code = `declare const t: (key: string) => string; export const element = ${jsx};`;
    expect(await violations(code)).toEqual([]);
  });
});

describe("the message file", () => {
  let changedMessages: string;

  // Finds used keys that are missing and keys that nothing uses. Keys put together at run
  // time, such as `areas.${area}.title`, are covered by the type check instead.
  const check = (locales: string) =>
    spawnSync(
      "pnpm",
      [
        "exec",
        "i18n-check",
        "--source",
        "de",
        "--format",
        "next-intl",
        "--locales",
        locales,
      ].concat(["--unused", "apps/web/app", "apps/web/src"]),
      { cwd: root, encoding: "utf8" },
    );

  beforeAll(async () => {
    changedMessages = await mkdtemp(join(tmpdir(), "messages-"));
  });

  afterAll(() => rm(changedMessages, { recursive: true }));

  test("has exactly the keys that are used", () => {
    const { status, stdout } = check("apps/web/messages");
    expect(stdout).toContain("No undefined keys found!");
    expect(stdout).toContain("No unused keys found!");
    expect(status).toBe(0);
  });

  test("fails the check when a key is missing or unused", async () => {
    const { title, ...calendar } = messages.calendar;
    await writeFile(
      join(changedMessages, "de.json"),
      JSON.stringify({ ...messages, calendar: { ...calendar, heading: title } }),
    );

    const { status, stdout } = check(changedMessages);
    expect(stdout).toContain("calendar.title");
    expect(stdout).toContain("calendar.heading");
    expect(status).toBe(1);
  });
});
