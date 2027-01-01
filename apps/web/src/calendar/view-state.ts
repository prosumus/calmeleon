import {
  createParser,
  createSerializer,
  type inferParserType,
  parseAsNativeArrayOf,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";

// What the address of the calendar says. The browser uses this too, so it must not import
// `@calmeleon/core` or use `Temporal`, which not every browser knows.

/** A month such as `2027-03`. */
const parseAsMonth = createParser({
  parse: (text) => (/^(19|2\d)\d\d-(0[1-9]|1[0-2])$/.test(text) ? text : null),
  serialize: (month: string) => month,
});

const values = parseAsNativeArrayOf(parseAsString);

/** The filter, in parameters with the same names as in the API and in ICS links. */
export const filterParsers = {
  unit: values,
  category: values,
  place: values,
  location: values,
  q: values,
  "-unit": values,
  "-category": values,
  "-place": values,
  "-location": values,
  "-q": values,
};

export const viewParsers = {
  ...filterParsers,
  view: parseAsStringLiteral(["list", "month", "map"]).withDefault("list"),
  month: parseAsMonth,
  /** Where a further page of the list begins. */
  cursor: parseAsString,
};
export type ViewState = inferParserType<typeof viewParsers>;

const serialize = createSerializer(viewParsers);

/** The address of the calendar with some changes to what is shown now. */
export const calendarPath = (state: ViewState, changes: Partial<ViewState> = {}): string =>
  serialize("/", { ...state, ...changes });

/** The values of the fields that are set, which is what the filter schemas check. */
export function filterOf(state: ViewState): Partial<Record<keyof typeof filterParsers, string[]>> {
  return Object.fromEntries(
    (Object.keys(filterParsers) as (keyof typeof filterParsers)[]).flatMap((name) => {
      const wanted = state[name].filter((value) => value.trim() !== "");
      return wanted.length > 0 ? [[name, wanted]] : [];
    }),
  );
}
