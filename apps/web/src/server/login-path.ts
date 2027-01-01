const START = "/admin";

/** Where to go after the login: a page of the administration, never another website. */
export function pathAfterLogin(requested: unknown): string {
  return typeof requested === "string" && /^\/admin(\/[\w-]+)*$/.test(requested)
    ? requested
    : START;
}

export function loginPath(after: string): string {
  return after === START ? "/login" : `/login?${new URLSearchParams({ next: after })}`;
}
