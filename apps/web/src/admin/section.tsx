import { Card } from "@heroui/react";
import type { ReactNode } from "react";

/** A part of a page with its own heading. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </Card>
  );
}
