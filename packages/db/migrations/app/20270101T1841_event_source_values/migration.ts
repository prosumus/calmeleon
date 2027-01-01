#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/63f6c93afcc40b1bfe0f8b0c0ad06152545e86955976196796762d7dd3db1688/contract';
import endContract from '../../snapshots/63f6c93afcc40b1bfe0f8b0c0ad06152545e86955976196796762d7dd3db1688/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cb259172c5e6058ed8896013a9f6910f5337c9a96bb5c337738238718002bccc/contract';
import startContract from '../../snapshots/cb259172c5e6058ed8896013a9f6910f5337c9a96bb5c337738238718002bccc/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('sourceValues', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
