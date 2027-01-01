import { createLoader } from "nuqs/server";
import { expect, test } from "vitest";

import { filterQuerySchema, formatFilterQuery } from "./event-query.ts";
import { calendarPath, filterOf, filterParsers, viewParsers } from "./view-state.ts";

const read = createLoader(viewParsers);

test("the address holds the whole view and can be passed on", () => {
  const state = read("?view=month&month=2027-03&unit=city/music&category=a,b&category=c%26d&-q=x");

  expect(state).toMatchObject({
    view: "month",
    month: "2027-03",
    unit: ["city/music"],
    category: ["a,b", "c&d"],
    "-q": ["x"],
  });
  expect(read(new URL(calendarPath(state), "https://example.org"))).toEqual(state);
});

test("a change keeps the rest, and what is not set does not appear", () => {
  const state = read("?q=choir&view=month&month=2027-03");

  expect(calendarPath(state, { view: "list", month: null })).toBe("/?q=choir");
  expect(calendarPath(read(""))).toBe("/");
});

test.each(["2027-13", "2027-3", "0027-03", "soon"])("the month %s is ignored", (month) => {
  expect(read({ month, view: "year" })).toMatchObject({ month: null, view: "list" });
});

test("the filter of an address is the filter of the ICS link", () => {
  const query =
    "unit=city&category=Festival&place=hall&location=Park&q=choir&-unit=city%2Fmusic&-q=x";
  const filter = filterOf(read(`?${query}&q=&view=month&cursor=abc`));

  expect(new URLSearchParams(formatFilterQuery(filterQuerySchema.parse(filter)))).toEqual(
    new URLSearchParams(query),
  );
});

test("the page has every field that visitors can filter by", () => {
  expect(Object.keys(filterParsers).toSorted()).toEqual(
    Object.keys(filterQuerySchema.shape).toSorted(),
  );
});
