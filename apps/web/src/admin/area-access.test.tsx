import { createAccess } from "@calmeleon/core";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { areaPage } from "./area-access.tsx";

const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../server/current-user.ts", () => session);

const render = vi.fn(() => "content");
const userWith = (isAdmin: boolean) => ({
  access: createAccess({ userId: "ada", isAdmin, unitIds: [] }),
});

async function html(area: "rules" | "sources"): Promise<string> {
  const page = await areaPage(area, render)({});
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      {page}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("a page is shown to those who may see its area", async () => {
  session.requireSession.mockResolvedValue(userWith(false));
  expect(await html("sources")).toBe("content");
  expect(session.requireSession).toHaveBeenCalledWith("/admin/sources");

  session.requireSession.mockResolvedValue(userWith(true));
  expect(await html("rules")).toBe("content");
});

test("a page for admins is not even prepared for others", async () => {
  session.requireSession.mockResolvedValue(userWith(false));

  expect(await html("rules")).toContain(messages.admin.forbidden);
  expect(render).not.toHaveBeenCalled();
});

test("nothing is prepared without a login", async () => {
  session.requireSession.mockRejectedValue(new Error("redirect"));

  await expect(html("sources")).rejects.toThrow("redirect");
  expect(render).not.toHaveBeenCalled();
});
