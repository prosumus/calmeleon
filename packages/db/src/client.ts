import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";

import type { Contract } from "../prisma/contract.d.ts";
import contractJson from "../prisma/contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);

export interface ClientOptions {
  url: string;
  /** Receives warnings, for example when the database does not match the contract. */
  log?: {
    info(event: unknown): void;
    warn(event: unknown): void;
    error(event: unknown): void;
  };
}

/** Creates a client. It connects on first use. */
export function createClient({ url, log }: ClientOptions) {
  return postgres({ contract, url, ...(log ? { log } : {}) });
}

export type Client = ReturnType<typeof createClient>;
type Transaction = Parameters<Parameters<Client["transaction"]>[0]>[0];

/** The client itself or a transaction on it. Repositories work with both. */
export type Queries = Client | Transaction;
