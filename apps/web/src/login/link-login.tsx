"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Notice } from "../components/notice.tsx";
import { LinkForm } from "./login-form.tsx";
import { readPasswordLink } from "./password-link.ts";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The form for a password link. Only the browser knows the part after `#`. */
export function LinkLogin() {
  const t = useTranslations("login.errors");
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => null,
  );
  if (hash === null) return null;
  const link = readPasswordLink(hash);
  return link ? <LinkForm {...link} /> : <Notice>{t("link")}</Notice>;
}
