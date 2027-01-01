import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import { expect } from "vitest";

export interface OpenApi {
  paths: Record<string, Record<string, { parameters?: { name: string; required?: boolean }[] }>>;
}

/** Checks that an answer is as the OpenAPI document describes it, and returns its body. */
export async function expectDescribed(
  document: OpenApi,
  { method, route, status }: { method: string; route: string; status: number },
  response: Response,
): Promise<unknown> {
  const text = await response.text();
  expect(response.status, `${method} ${route}: ${text}`).toBe(status);
  const described = ["paths", route, method.toLowerCase(), "responses", String(status)];
  const ajv = new Ajv2020({ strict: false, allErrors: true, formats: fullFormats });
  ajv.addSchema(document, "api");
  const schemaAt = (place: string[]) => {
    const pointer = place
      .map((part) => part.replaceAll("/", "~1"))
      .map(encodeURIComponent)
      .join("/");
    return ajv.compile({ $ref: `api#/${pointer}` });
  };
  if (text === "") {
    schemaAt(described);
    return null;
  }
  const type = status < 300 ? "application/json" : "application/problem+json";
  expect(response.headers.get("content-type")).toMatch(new RegExp(`^${type.replace("+", "\\+")}`));
  const body: unknown = JSON.parse(text);
  const validate = schemaAt([...described, "content", type, "schema"]);
  expect(validate(body), JSON.stringify(validate.errors)).toBe(true);
  return body;
}
