import { createAccess } from "@calmeleon/core";
import { JobQueueUnavailableError } from "@calmeleon/db";
import { beforeEach, expect, test, vi } from "vitest";

import { NotFoundError } from "../../server/errors.ts";
import { decideSuggestionAction, setLimitsAction } from "./actions.ts";

const services = vi.hoisted(() => ({
  decideSuggestion: vi.fn(),
  setSuggestionLimits: vi.fn(),
  suggestionKinds: ["unit", "category", "duplicate"],
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/suggestions.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const queue = { requestSuggestions: vi.fn() };
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const suggestionId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, access, queue });
});

test("passes a decision on", async () => {
  const entries = form({ suggestionId, verdict: "accepted" });
  expect(await decideSuggestionAction({}, entries)).toEqual({ result: undefined });
  expect(services.decideSuggestion).toHaveBeenCalledWith(
    database,
    access,
    { suggestionId, verdict: "accepted" },
    expect.any(Date),
  );

  services.decideSuggestion.mockRejectedValue(new NotFoundError());
  expect(await decideSuggestionAction({}, entries)).toEqual({ error: "notFound" });
});

const limits = {
  kind: "unit",
  isEnabled: "false",
  requiredDecisions: "150",
  requiredPercent: "85",
};

test("saves the limits and asks for new suggestions, if the worker can be reached", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  queue.requestSuggestions.mockRejectedValue(new JobQueueUnavailableError());
  expect(await setLimitsAction({}, form(limits))).toEqual({ result: undefined });
  expect(services.setSuggestionLimits).toHaveBeenCalledWith(database, access, {
    kind: "unit",
    isEnabled: false,
    requiredDecisions: 150,
    requiredPrecision: 0.85,
  });
  expect(queue.requestSuggestions).toHaveBeenCalledOnce();
  consoleError.mockRestore();
});

test("duplicates can only be switched on or off", async () => {
  await setLimitsAction({}, form({ kind: "duplicate", isEnabled: "false" }));
  expect(services.setSuggestionLimits).toHaveBeenCalledWith(database, access, {
    kind: "duplicate",
    isEnabled: false,
  });
});

test.each([
  ["requiredDecisions", "0"],
  ["requiredDecisions", "many"],
  ["requiredPercent", "101"],
])("refuses %s = %s", async (field, value) => {
  expect(await setLimitsAction({}, form({ ...limits, [field]: value }))).toEqual({
    error: "invalid",
    fields: [field],
  });
  expect(services.setSuggestionLimits).not.toHaveBeenCalled();
});
