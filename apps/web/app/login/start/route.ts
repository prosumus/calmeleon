import { startLogin } from "../../../src/server/login.ts";
import { getRuntime } from "../../../src/server/runtime.ts";

export async function POST(request: Request): Promise<Response> {
  const runtime = getRuntime();
  if (!runtime) return new Response(null, { status: 404 });
  const form = await request.formData();
  return startLogin(runtime, request.headers, form.get("next"));
}
