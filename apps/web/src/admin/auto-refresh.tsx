"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVAL_MS = 2_000;
/** Afterwards the worker is probably not there; nobody should ask forever. */
const ATTEMPTS = 60;

/** Loads the data of the page again and again while `isActive`, to show what the worker did. */
export function AutoRefresh({ isActive }: { isActive: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!isActive) return;
    let attempts = 0;
    const timer = setInterval(() => {
      router.refresh();
      if (++attempts >= ATTEMPTS) clearInterval(timer);
    }, INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isActive, router]);
  return null;
}
