#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/aa4cb0e91db9483531a295308298105d67b64170faaa87340063d55e36b3e22d/contract';
import endContract from '../../snapshots/aa4cb0e91db9483531a295308298105d67b64170faaa87340063d55e36b3e22d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract';
import startContract from '../../snapshots/e04d6a00ef48c75bad2d06c37988423c10ab597a09012d3fa223dfc3fff3fdeb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'PossibleDuplicate',
        constraint: 'PossibleDuplicate_reason_check_72e9d15c',
      }),
      this.addColumn({
        schema: 'public',
        table: 'MatchDecision',
        column: col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'MatchDecision',
        constraint: 'MatchDecision_reason_check_203d6260',
        expression: sql`"reason" IN ('rule', 'numbers', 'dates', 'group', 'meaning')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'PossibleDuplicate',
        constraint: 'PossibleDuplicate_reason_check_203d6260',
        expression: sql`"reason" IN ('rule', 'numbers', 'dates', 'group', 'meaning')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
