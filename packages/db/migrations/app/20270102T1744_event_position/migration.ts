#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3740ea6da9523122467383626ed8a8eff781e71a2e4c73a475df16a3914b36ae/contract';
import startContract from '../../snapshots/3740ea6da9523122467383626ed8a8eff781e71a2e4c73a475df16a3914b36ae/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cc71e243a3243ac0d832f1131c6cdbb85ae1802b1b6614f4f007e78614f5682c/contract';
import endContract from '../../snapshots/cc71e243a3243ac0d832f1131c6cdbb85ae1802b1b6614f4f007e78614f5682c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
