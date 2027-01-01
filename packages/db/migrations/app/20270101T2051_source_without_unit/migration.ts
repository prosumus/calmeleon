#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract';
import startContract from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/90e551e08f8a9acf80f86ecf0ed0fc7d58a02aea913bad005028faaadf94a764/contract';
import endContract from '../../snapshots/90e551e08f8a9acf80f86ecf0ed0fc7d58a02aea913bad005028faaadf94a764/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropNotNull({ schema: 'public', table: 'Source', column: 'ownerUnitId' })];
  }
}

MigrationCLI.run(import.meta.url, M);
