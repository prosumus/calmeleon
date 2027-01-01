import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import messages from "../../messages/de.json";
import { formats } from "../../src/i18n/formats.ts";

/** The HTML of a component with the German texts, as the server sends it. */
export const renderHtml = (children: ReactNode): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={messages}
      formats={formats}
      timeZone="Europe/Berlin"
    >
      {children}
    </NextIntlClientProvider>,
  );
