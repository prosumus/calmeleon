#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/011df751c0f88fdc428a92f79786f4a4e69f40e3dbcb9ac896ad3d02ed3252b3/contract';
import endContract from '../../snapshots/011df751c0f88fdc428a92f79786f4a4e69f40e3dbcb9ac896ad3d02ed3252b3/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9f641ca8307042ce892737696dc26e08b11b3bcf3eb8737e53f91a021dd95550/contract';
import startContract from '../../snapshots/9f641ca8307042ce892737696dc26e08b11b3bcf3eb8737e53f91a021dd95550/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'PossibleDuplicate',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('firstId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('rule', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('secondId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('similarity', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('PossibleDuplicate_ordered_pair_00ad6add', sql`"firstId" < "secondId"`),
          checkExpression(
            'PossibleDuplicate_reason_check_72e9d15c',
            sql`"reason" IN ('rule', 'numbers', 'dates', 'group')`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('originId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('withdrawnAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'PossibleDuplicate',
        constraint: 'PossibleDuplicate_firstId_secondId_key',
        columns: ['firstId', 'secondId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Event',
        index: 'Event_originId_idx_9130075c',
        columns: ['originId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PossibleDuplicate',
        index: 'PossibleDuplicate_secondId_idx_24913490',
        columns: ['secondId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Event',
        foreignKey: {
          name: 'Event_originId_fkey',
          columns: ['originId'],
          references: { schema: 'public', table: 'SourceEvent', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PossibleDuplicate',
        foreignKey: {
          name: 'PossibleDuplicate_secondId_fkey',
          columns: ['secondId'],
          references: { schema: 'public', table: 'SourceEvent', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PossibleDuplicate',
        foreignKey: {
          name: 'PossibleDuplicate_firstId_fkey',
          columns: ['firstId'],
          references: { schema: 'public', table: 'SourceEvent', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
