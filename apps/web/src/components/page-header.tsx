import type { ReactNode } from "react";

/** The heading of a page. Every page has exactly one. */
export function PageHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {description !== undefined && <p className="mt-1 text-muted">{description}</p>}
    </header>
  );
}
