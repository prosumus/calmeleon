import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import messages from "../messages/de.json";
import ErrorPage from "./error.tsx";

test("a failing page shows a German message and a way to try again", () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages}>
      <ErrorPage reset={() => undefined} />
    </NextIntlClientProvider>,
  );

  expect(html).toContain("Etwas ist schiefgelaufen");
  expect(html).toContain("Erneut versuchen");
});
