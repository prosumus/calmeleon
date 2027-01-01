import type messages from "../../messages/de.json";

/** An area of the administration: the folder in `app/admin` and the key in `admin.areas`. */
export type AdminArea = keyof (typeof messages)["admin"]["areas"];

type AdminGroup = keyof (typeof messages)["admin"]["groups"];

/** The navigation of the administration, in the order shown. */
export const adminGroups: readonly { id: AdminGroup; areas: readonly AdminArea[] }[] = [
  { id: "content", areas: ["events", "duplicates", "suggestions", "calendars"] },
  { id: "setup", areas: ["sources", "units", "places", "rules"] },
  { id: "access", areas: ["users", "api-tokens", "audit-log"] },
];

/** Areas in which only admins may do anything. In all others, editors see what is theirs. */
const adminOnly: ReadonlySet<AdminArea> = new Set(["places", "rules", "users", "audit-log"]);

export const isAreaOpen = (area: AdminArea, { isAdmin }: { isAdmin: boolean }) =>
  isAdmin || !adminOnly.has(area);

export const adminAreaPath = (area: AdminArea) => `/admin/${area}`;

/** Whether `pathname` is the page of the area or one below it. */
export function isInAdminArea(pathname: string, area: AdminArea): boolean {
  const path = adminAreaPath(area);
  return pathname === path || pathname.startsWith(`${path}/`);
}
