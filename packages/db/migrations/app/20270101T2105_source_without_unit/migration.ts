#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/27a052270d6f6211e13fa9f37764308c5a0ef4e5dec68bea8653c7bceab0c99f/contract';
import endContract from '../../snapshots/27a052270d6f6211e13fa9f37764308c5a0ef4e5dec68bea8653c7bceab0c99f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2a29c8d2cbc37746b5204973b6805d1901b28c54e32eff4354fcd87f0a078000/contract';
import startContract from '../../snapshots/2a29c8d2cbc37746b5204973b6805d1901b28c54e32eff4354fcd87f0a078000/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropNotNull({ schema: 'public', table: 'Source', column: 'ownerUnitId' })];
  }
}

MigrationCLI.run(import.meta.url, M);
