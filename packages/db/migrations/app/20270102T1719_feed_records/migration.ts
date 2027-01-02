#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3740ea6da9523122467383626ed8a8eff781e71a2e4c73a475df16a3914b36ae/contract';
import endContract from '../../snapshots/3740ea6da9523122467383626ed8a8eff781e71a2e4c73a475df16a3914b36ae/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9c5d22c3df2604b2757ab5853b79afece1184fbbaf685cd31c5e7a7a169fa093/contract';
import startContract from '../../snapshots/9c5d22c3df2604b2757ab5853b79afece1184fbbaf685cd31c5e7a7a169fa093/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'FeedOrganizer',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('shortName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('uid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('unitId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'FeedPlace',
        columns: [
          col('accuracy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('shortName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('uid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FeedOrganizer',
        constraint: 'FeedOrganizer_uid_key',
        columns: ['uid'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FeedPlace',
        constraint: 'FeedPlace_uid_key',
        columns: ['uid'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FeedOrganizer',
        index: 'FeedOrganizer_unitId_idx_be785412',
        columns: ['unitId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FeedPlace',
        index: 'FeedPlace_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FeedOrganizer',
        foreignKey: {
          name: 'FeedOrganizer_unitId_fkey',
          columns: ['unitId'],
          references: { schema: 'public', table: 'OrgUnit', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FeedPlace',
        foreignKey: {
          name: 'FeedPlace_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
