import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import { getRequestConfig } from "next-intl/server";

import messages from "../../messages/de.json";
import { formats } from "./formats.ts";
import { locale } from "./locale.ts";

export default getRequestConfig(() => ({
  locale,
  messages,
  formats,
  timeZone: DEFAULT_TIME_ZONE,
}));
