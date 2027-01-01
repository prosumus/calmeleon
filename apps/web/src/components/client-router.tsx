"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import { I18nProvider, RouterProvider } from "react-aria-components";

declare module "react-aria-components" {
  interface RouterConfig {
    routerOptions: NonNullable<Parameters<ReturnType<typeof useRouter>["push"]>[1]>;
  }
}

/**
 * Lets HeroUI links and menus change the page without loading it anew, and gives HeroUI the
 * language of the page. Otherwise number fields and spoken texts follow the browser.
 */
export function ClientRouter({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    <I18nProvider locale={useLocale()}>
      <RouterProvider navigate={(href, options) => router.push(href, options)}>
        {children}
      </RouterProvider>
    </I18nProvider>
  );
}
