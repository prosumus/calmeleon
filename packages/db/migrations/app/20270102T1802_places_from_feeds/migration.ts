#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/28f73b26ae89d11bcab6b614cd2a20aba19b839541ed008aaa89e67f5fb90e24/contract';
import endContract from '../../snapshots/28f73b26ae89d11bcab6b614cd2a20aba19b839541ed008aaa89e67f5fb90e24/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cc71e243a3243ac0d832f1131c6cdbb85ae1802b1b6614f4f007e78614f5682c/contract';
import startContract from '../../snapshots/cc71e243a3243ac0d832f1131c6cdbb85ae1802b1b6614f4f007e78614f5682c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AddressQuery',
        columns: [
          col('answer', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('answeredAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('query', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedOrganizer',
        column: col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedOrganizer',
        column: col('placeId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedOrganizer',
        column: col('placeLink', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedOrganizer',
        column: col('unitLink', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedOrganizer',
        column: col('url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FeedPlace',
        column: col('placeLink', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('website', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Place',
        column: col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Place',
        column: col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Place',
        column: col('website', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'AddressQuery',
        constraint: 'AddressQuery_query_key',
        columns: ['query'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'FeedOrganizer',
        constraint: 'FeedOrganizer_placeLink_check_70d65784',
        expression: sql`"placeLink" IN ('matched', 'created', 'decided')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'FeedOrganizer',
        constraint: 'FeedOrganizer_unitLink_check_f7d97e44',
        expression: sql`"unitLink" IN ('matched', 'created', 'decided')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'FeedPlace',
        constraint: 'FeedPlace_placeLink_check_70d65784',
        expression: sql`"placeLink" IN ('matched', 'created', 'decided')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'AddressQuery',
        index: 'AddressQuery_answeredAt_idx_6ba8226f',
        columns: ['answeredAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FeedOrganizer',
        index: 'FeedOrganizer_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FeedOrganizer',
        foreignKey: {
          name: 'FeedOrganizer_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
