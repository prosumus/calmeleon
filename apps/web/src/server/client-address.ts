import ipaddr from "ipaddr.js";

/**
 * The address a request comes from, to count attempts. It is the last one in `X-Forwarded-For`,
 * which the proxy in front of calmeleon adds; senders can make up those before it. Next.js fills
 * in the header if there is no proxy.
 */
export function clientAddress(headers: Headers): string {
  const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  if (!ipaddr.isValid(last)) return "unknown";
  const address = ipaddr.process(last);
  // One connection usually has a whole /64 network of IPv6 addresses.
  return address instanceof ipaddr.IPv6 ? address.parts.slice(0, 4).join(":") : address.toString();
}
