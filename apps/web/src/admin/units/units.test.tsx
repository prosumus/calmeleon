import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { unitRow } from "../../../test/support/rows.ts";
import { UnitList } from "./unit-list.tsx";
import { UnitPage } from "./unit-page.tsx";
import { unitTree } from "./unit-tree.ts";

vi.mock("./actions.ts", () => ({
  createUnitAction: vi.fn(),
  deleteUnitAction: vi.fn(),
  moveUnitAction: vi.fn(),
  renameUnitAction: vi.fn(),
  updateUnitAddressAction: vi.fn(),
}));

const texts = messages.admin.areas.units;
const city = unitRow("city", "Stadt");
const music = unitRow("music", "Musikschule", "city");
const choir = unitRow("choir", "Chor", "music");
const band = unitRow("band", "Band", "music");
const sport = unitRow("sport", "Sport", "city");
const all = [city, music, choir, band, sport];

describe("the tree", () => {
  const node = (id: string, label: string, children: unknown[] = []) => ({ id, label, children });

  test("has every unit below its parent, sorted by name", () => {
    expect(unitTree(all, all)).toEqual([
      node("city", "Stadt", [
        node("music", "Musikschule", [node("band", "Band"), node("choir", "Chor")]),
        node("sport", "Sport"),
      ]),
    ]);
  });

  test("starts with the editable units, named by their path", () => {
    expect(unitTree(all, [choir, sport])).toEqual([
      node("choir", "Stadt › Musikschule › Chor"),
      node("sport", "Stadt › Sport"),
    ]);
  });
});

test("the list links to all units and offers new organisations to those who may", () => {
  const html = renderHtml(<UnitList tree={unitTree(all, all)} canCreate canLink />);
  expect(html).toContain("/admin/units/feeds");
  expect(html.match(/href="\/admin\/units\/(?!feeds)[a-z]+"/g)).toHaveLength(all.length);
  expect(html).toContain(texts.create.title);

  const empty = renderHtml(<UnitList tree={[]} canCreate={false} canLink={false} />);
  expect(empty).not.toContain("/admin/units/feeds");
  expect(empty).toContain(texts.empty);
  expect(empty).not.toContain(texts.create.title);
});

describe("the page of a unit", () => {
  const page = (props: Partial<ComponentProps<typeof UnitPage>>) =>
    renderHtml(
      <UnitPage
        unit={music}
        units={all}
        canLookUp={false}
        rights={{ extend: false, delete: false, moveTo: [] }}
        changes={[]}
        {...props}
      />,
    );

  test("shows its place and what is below it", () => {
    const html = page({});
    expect(html).toContain("Gehört zu Stadt");
    expect(html).toContain('href="/admin/units/choir"');
    expect(html).not.toContain('href="/admin/units/sport"');

    expect(page({ unit: city })).toContain(texts.top);
    expect(page({ unit: sport })).toContain(texts.children.empty);
  });

  test("has the address of the unit", () => {
    const address = { address: "Markt 1", latitude: 50.5, longitude: 11.25 };
    const html = page({ unit: unitRow("city", "Stadt", null, address) });
    expect(html).toContain('value="Markt 1"');
    expect(html).toContain('value="50.5, 11.25"');
  });

  test("offers only what the user may do", () => {
    const without = page({});
    const offers = [texts.create.subTitle, texts.move.title, texts.delete.title];
    for (const offer of offers) expect(without).not.toContain(offer);

    const html = page({ rights: { extend: true, delete: true, moveTo: [null, "sport"] } });
    for (const offer of offers) expect(html).toContain(offer);
    expect(html).toContain(`>${texts.top}</option>`);
    expect(html).toContain(">Stadt › Sport</option>");
    expect(html).not.toContain(">Stadt › Musikschule › Chor</option>");
  });
});
