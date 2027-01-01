#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract';
import endContract from '../../snapshots/684a7d35276f8a348200efa6d3c465b25b2a4d1b4eb11eaa4c1d151839bb9e74/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/84289fe80a42e34ebf2a99b3deea479165ca8872ef9aea06da6a7d1cbc5e5909/contract';
import startContract from '../../snapshots/84289fe80a42e34ebf2a99b3deea479165ca8872ef9aea06da6a7d1cbc5e5909/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'PlaceDecision',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decidedById', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('original', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('placeId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('text', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Event',
        column: col('placeId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Source',
        column: col('defaultPlaceId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'PlaceDecision',
        constraint: 'PlaceDecision_text_key',
        columns: ['text'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Event',
        index: 'Event_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PlaceDecision',
        index: 'PlaceDecision_decidedById_idx_8194d55f',
        columns: ['decidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PlaceDecision',
        index: 'PlaceDecision_placeId_idx_918e92e1',
        columns: ['placeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Source',
        index: 'Source_defaultPlaceId_idx_426fc7bb',
        columns: ['defaultPlaceId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Event',
        foreignKey: {
          name: 'Event_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PlaceDecision',
        foreignKey: {
          name: 'PlaceDecision_decidedById_fkey',
          columns: ['decidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PlaceDecision',
        foreignKey: {
          name: 'PlaceDecision_placeId_fkey',
          columns: ['placeId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Source',
        foreignKey: {
          name: 'Source_defaultPlaceId_fkey',
          columns: ['defaultPlaceId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
