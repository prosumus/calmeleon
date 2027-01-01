#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/011df751c0f88fdc428a92f79786f4a4e69f40e3dbcb9ac896ad3d02ed3252b3/contract';
import startContract from '../../snapshots/011df751c0f88fdc428a92f79786f4a4e69f40e3dbcb9ac896ad3d02ed3252b3/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cb259172c5e6058ed8896013a9f6910f5337c9a96bb5c337738238718002bccc/contract';
import endContract from '../../snapshots/cb259172c5e6058ed8896013a9f6910f5337c9a96bb5c337738238718002bccc/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('lockedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('username', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'User',
        constraint: 'User_username_key',
        columns: ['username'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
