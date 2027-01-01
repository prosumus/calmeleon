import { defineConfig as ormConfig } from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

// Emitting, planning and checking work without a database; only `prisma db …` needs the URL.
const url = process.env["DATABASE_URL"];

export default definePrismaConfig({
  parent: false,
  orm: ormConfig({
    contract: "./prisma/contract.prisma",
    migrations: { dir: "./migrations" },
    ...(url ? { db: { connection: url } } : {}),
  }),
});
