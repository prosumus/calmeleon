import { endLogin } from "../../src/server/login.ts";
import { getRuntime } from "../../src/server/runtime.ts";

export async function POST(request: Request): Promise<Response> {
  const runtime = getRuntime();
  return runtime ? endLogin(runtime, request.headers) : new Response(null, { status: 404 });
}
