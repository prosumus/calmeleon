import type { Correction, CorrectionField } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_EventCorrection>;

/** An editor's value for one field of a published event. */
export type StoredCorrection = Omit<Row, "field" | "value" | "sourceValue"> &
  Correction & {
    /** What the sources said when the editor last looked at it. */
    sourceValue: unknown;
  };

export type CorrectionInput = Correction & {
  eventId: string;
  sourceValue: unknown;
  /** `null` if the user does not exist any more. */
  editedById: string | null;
};

export function createEventCorrectionRepository(db: Queries) {
  const corrections = db.orm.public.EventCorrection;

  return {
    list: async (): Promise<StoredCorrection[]> => (await corrections.all()).map(fromRow),

    listByEvent: async (eventId: string): Promise<StoredCorrection[]> =>
      (
        await corrections
          .where({ eventId })
          .orderBy((correction) => correction.field.asc())
          .all()
      ).map(fromRow),

    /** Stores a correction, replacing an earlier one of the same field. */
    async set({ eventId, field, editedById, ...input }: CorrectionInput): Promise<void> {
      const content = {
        value: input.value as Row["value"],
        sourceValue: input.sourceValue as Row["sourceValue"],
        editedById,
      };
      await corrections.upsert({
        create: { eventId, field, ...content },
        update: content,
        conflictOn: ["eventId", "field"],
      });
    },

    /** Returns `false` if there was no such correction. */
    async remove(eventId: string, field: CorrectionField): Promise<boolean> {
      return (await corrections.where({ eventId, field }).deleteAndCount()) > 0;
    },
  };
}

export type EventCorrectionRepository = ReturnType<typeof createEventCorrectionRepository>;

/** Only checked corrections are written, so the shape is known. */
const fromRow = (row: Row) => row as unknown as StoredCorrection;
