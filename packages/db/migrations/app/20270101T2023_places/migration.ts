#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/c8488948a87bb710c166bf26b60d418c819d423d43d812e2bd7c6ff6a912f28e/contract';
import endContract from '../../snapshots/c8488948a87bb710c166bf26b60d418c819d423d43d812e2bd7c6ff6a912f28e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract';
import startContract from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract.json' with { type: 'json' };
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
        table: 'Place',
        columns: [
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('aliases', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('mapUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('parentId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Place_aliases_elem_not_null_3676266c',
            sql`array_position("aliases", NULL) IS NULL`,
          ),
          checkExpression(
            'Place_coordinates_f54f90a0',
            sql`(latitude IS NULL) = (longitude IS NULL) AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180`,
          ),
          checkExpression(
            'Place_country_at_top_5a536cef',
            sql`(kind = 'country') = ("parentId" IS NULL)`,
          ),
          checkExpression(
            'Place_kind_check_07730f28',
            sql`"kind" IN ('country', 'city', 'building', 'floor', 'room', 'area')`,
          ),
          checkExpression('Place_not_own_parent_69575d14', sql`"parentId" <> id`),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrgUnit',
        column: col('mapUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'OrgUnit',
        constraint: 'OrgUnit_coordinates_f54f90a0',
        expression: sql`(latitude IS NULL) = (longitude IS NULL) AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'Place',
        constraint: 'Place_parentId_name_key',
        columns: ['parentId', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Place',
        index: 'Place_root_name_834b2e07',
        columns: ['name'],
        extras: { where: sql`"parentId" IS NULL`, unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Place',
        foreignKey: {
          name: 'Place_parentId_fkey',
          columns: ['parentId'],
          references: { schema: 'public', table: 'Place', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
