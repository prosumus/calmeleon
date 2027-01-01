import { expect, test } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { auditRow } from "../../../test/support/rows.ts";
import { ChangeList } from "./change-list.tsx";

const texts = messages.admin.changes;

test("says what was done to what, and by whom", () => {
  const html = renderHtml(
    <ChangeList
      showTarget
      changes={[
        { entry: auditRow({ id: "1", action: "unit.moved" }), actor: "Ada", target: "Chor" },
        { entry: auditRow({ id: "2", action: "a.newer-one" }), actor: null, target: null },
      ]}
    />,
  );

  expect(html).toContain(`${texts.actions.unit.moved}<strong>: Chor</strong>`);
  expect(html).toContain("01.01.2027, 12:00 · Ada");
  expect(html).toContain("a.newer-one");
  expect(html).toContain(texts.unknownActor);
});

test.each([
  ["Source", "source.updated", { url: "x", unknown: "x" }, "ICS-Link, unknown"],
  ["Event", "event.corrected", { title: "x", unitId: "x" }, "Titel, Organisation"],
])("names the changed fields of a %s", (targetType, action, details, expected) => {
  const entry = auditRow({ targetType, action, details });
  const html = renderHtml(<ChangeList changes={[{ entry, actor: "Ada", target: null }]} />);
  expect(html).toContain(`Geändert: ${expected}`);
});

test("says when there is nothing", () => {
  expect(renderHtml(<ChangeList changes={[]} />)).toContain(texts.empty);
});
