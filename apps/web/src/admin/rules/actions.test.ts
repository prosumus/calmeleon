import { AccessDeniedError, createAccess } from "@calmeleon/core";
import { beforeEach, expect, test, vi } from "vitest";

import { activateAction, saveAction } from "./actions.ts";

const services = vi.hoisted(() => ({ saveRuleSet: vi.fn(), activateRuleSet: vi.fn() }));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/rule-sets.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect to ${path}`);
  },
}));

const database = {};
const access = createAccess({ userId: "admin", isAdmin: true, unitIds: [] });
const id = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const problems = [{ code: "unknown-unit", path: ["organiser", 0, "unit"], message: "" }];

const activation = (ruleSetId: string) => {
  const form = new FormData();
  form.set("ruleSetId", ruleSetId);
  return form;
};

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, access });
});

test("a saved version is opened, so that its preview is next", async () => {
  services.saveRuleSet.mockResolvedValue({ status: "saved", ruleSet: { id } });
  await expect(saveAction({}, { version: 1 })).rejects.toThrow(`redirect to /admin/rules/${id}`);
  expect(services.saveRuleSet).toHaveBeenCalledExactlyOnceWith(database, access, { version: 1 });
});

test("problems go back to the editor", async () => {
  services.saveRuleSet.mockResolvedValue({ status: "invalid", problems });
  expect(await saveAction({}, {})).toEqual({ result: problems });
});

test("activating returns what is in the way, or nothing", async () => {
  services.activateRuleSet.mockResolvedValueOnce({ status: "invalid", problems });
  expect(await activateAction({}, activation(id))).toEqual({ result: problems });
  services.activateRuleSet.mockResolvedValueOnce({ status: "activated" });
  expect(await activateAction({}, activation(id))).toEqual({ result: [] });
  expect(services.activateRuleSet).toHaveBeenCalledWith(database, access, id, expect.any(Date));
});

test("without the right or with a wrong ID nothing is changed", async () => {
  expect(await activateAction({}, activation("x"))).toMatchObject({ error: "invalid" });
  expect(services.activateRuleSet).not.toHaveBeenCalled();

  services.saveRuleSet.mockRejectedValue(new AccessDeniedError("no"));
  expect(await saveAction({}, {})).toEqual({ error: "forbidden" });
});
