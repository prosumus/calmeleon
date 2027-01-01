import { getRuntime } from "../../../../../src/server/runtime.ts";

/**
 * The identity provider sends people back here. This is the only address of Better Auth that is
 * open; login and logout start in `app/login` and `app/logout`.
 */
export async function GET(request: Request): Promise<Response> {
  const runtime = getRuntime();
  return runtime ? runtime.auth.handler(request) : new Response(null, { status: 404 });
}
