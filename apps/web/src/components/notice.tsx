import { Card } from "@heroui/react";
import type { ReactNode } from "react";

/** A card with one sentence, for example when there is nothing to show. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <Card>
      <p>{children}</p>
    </Card>
  );
}
