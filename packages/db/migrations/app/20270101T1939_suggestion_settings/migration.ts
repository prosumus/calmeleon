#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/63f6c93afcc40b1bfe0f8b0c0ad06152545e86955976196796762d7dd3db1688/contract';
import startContract from '../../snapshots/63f6c93afcc40b1bfe0f8b0c0ad06152545e86955976196796762d7dd3db1688/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract';
import endContract from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  lit,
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
        table: 'SuggestionSetting',
        columns: [
          col('checked', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('checkedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('isEnabled', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requiredDecisions', 'int4', {
            notNull: true,
            default: lit(200),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('requiredPrecision', 'float8', {
            notNull: true,
            default: lit(0.9),
            codecRef: { codecId: 'pg/float8@1' },
          }),
          col('right', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SuggestionSetting_kind_check_06ded4a1',
            sql`"kind" IN ('unit', 'category', 'duplicate')`,
          ),
          checkExpression(
            'SuggestionSetting_limits_6bb26fd1',
            sql`"requiredDecisions" > 0 AND "requiredPrecision" BETWEEN 0 AND 1`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'SuggestionSetting',
        constraint: 'SuggestionSetting_kind_key',
        columns: ['kind'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
