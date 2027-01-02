#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/27a052270d6f6211e13fa9f37764308c5a0ef4e5dec68bea8653c7bceab0c99f/contract';
import startContract from '../../snapshots/27a052270d6f6211e13fa9f37764308c5a0ef4e5dec68bea8653c7bceab0c99f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9c5d22c3df2604b2757ab5853b79afece1184fbbaf685cd31c5e7a7a169fa093/contract';
import endContract from '../../snapshots/9c5d22c3df2604b2757ab5853b79afece1184fbbaf685cd31c5e7a7a169fa093/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Source',
        column: col('readerVersion', 'int4', {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
