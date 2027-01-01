#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/2a29c8d2cbc37746b5204973b6805d1901b28c54e32eff4354fcd87f0a078000/contract';
import endContract from '../../snapshots/2a29c8d2cbc37746b5204973b6805d1901b28c54e32eff4354fcd87f0a078000/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract';
import startContract from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('coordinatesFromGoogle', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('googlePlaceId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Place',
        column: col('coordinatesFromGoogle', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Place',
        column: col('googlePlaceId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
