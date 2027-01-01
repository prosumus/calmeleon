import type messages from "../../messages/de.json";
import type { formats } from "./formats.ts";
import type { locale } from "./locale.ts";

// Makes the type check refuse unknown message keys and formats.
declare module "next-intl" {
  interface AppConfig {
    Locale: typeof locale;
    Messages: typeof messages;
    Formats: typeof formats;
  }
}
