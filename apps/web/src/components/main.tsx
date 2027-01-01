import type { ReactNode } from "react";

/** The main part of a page and the target of the skip link. */
export function Main({ children }: { children: ReactNode }) {
  return (
    <main id="content" tabIndex={-1} className="min-w-0 outline-none">
      {children}
    </main>
  );
}
