type Value = string | number | boolean | null | undefined | readonly string[];

const toText = (value: Exclude<Value, null>) =>
  typeof value === "object" ? value.join("\n") : String(value);

/** Changed fields as the audit log keeps them: as text. */
export const forLog = (values: { [field: string]: Value }): Record<string, string | null> =>
  Object.fromEntries(
    Object.entries(values).map(([field, value]) => [field, value === null ? null : toText(value)]),
  );
