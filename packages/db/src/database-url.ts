/**
 * Reads the connection string from `DATABASE_URL`.
 * The value contains a password, so error messages never repeat it.
 */
export function readDatabaseUrl(env: Readonly<Record<string, string | undefined>>): string {
  const value = env["DATABASE_URL"];
  if (!value) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!/^postgres(ql)?:\/\//.test(value)) {
    throw new Error("DATABASE_URL must start with postgresql://");
  }
  return value;
}
