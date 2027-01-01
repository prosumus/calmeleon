import "./globals.css";

import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";

import { ClientRouter } from "../src/components/client-router.tsx";
import { SiteHeader } from "../src/components/site-header.tsx";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  const name = t("name");
  return { title: { default: name, template: `%s – ${name}` }, description: t("description") };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("app");
  return (
    <html lang={await getLocale()}>
      <body className="min-h-dvh bg-background text-foreground">
        <NextIntlClientProvider>
          <NuqsAdapter>
            <ClientRouter>
              <a
                href="#content"
                className="sr-only rounded-xl bg-surface px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
              >
                {t("skipToContent")}
              </a>
              <SiteHeader />
              <div className="mx-auto max-w-7xl px-4 py-8">{children}</div>
            </ClientRouter>
          </NuqsAdapter>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
