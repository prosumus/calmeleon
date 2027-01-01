// Stands in for `src/embed.ts` and ends at the first list of texts: with 7, or with 1 if it can see
// the address of the database.
process.on("message", () => process.exit("DATABASE_URL" in process.env ? 1 : 7));
