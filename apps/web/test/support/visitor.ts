import { PASSWORD } from "./login-environment.ts";

const entities: Record<string, string> = {
  "&quot;": '"',
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
};

/** Somebody with a browser without JavaScript: keeps cookies and fills in forms. */
export class Visitor {
  readonly #appUrl: string;
  readonly #headers: Record<string, string>;
  readonly #cookies = new Map<string, string>();

  /** `headers` are sent with every request, for example those of a proxy. */
  constructor(appUrl: string, headers: Record<string, string> = {}) {
    this.#appUrl = appUrl;
    this.#headers = headers;
  }

  /** The cookies for the website, as sent in a header. */
  get cookie(): string {
    return [...this.#cookies].map((pair) => pair.join("=")).join("; ");
  }

  /** One request to a path of the website, without following a redirect. */
  async request(target: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(new URL(target, this.#appUrl), {
      ...init,
      redirect: "manual",
      headers: { origin: this.#appUrl, ...this.#headers, cookie: this.cookie },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split(";");
      const [name = "", ...value] = pair.split("=");
      if (attributes.some((attribute) => /^\s*(max-age=0|expires=.* 1970 .*)$/i.test(attribute))) {
        this.#cookies.delete(name);
      } else {
        this.#cookies.set(name, value.join("="));
      }
    }
    return response;
  }

  /** Fills in the form in the main part of a page and sends it. */
  async submit(path: string, values: Record<string, string>): Promise<Response> {
    const html = await (await this.request(path)).text();
    const form = /<main.*?<form[^>]*>(.*?)<\/form>/s.exec(html)?.[1];
    if (form === undefined) throw new Error(`No form at ${path}`);
    const body = new FormData();
    for (const [input] of form.matchAll(/<input[^>]*>/g)) {
      const attribute = (name: string) =>
        new RegExp(` ${name}="([^"]*)"`)
          .exec(input)?.[1]
          ?.replaceAll(/&(quot|#x27|lt|gt|amp);/g, (entity) => entities[entity] ?? entity);
      const name = attribute("name");
      if (name !== undefined) body.set(name, attribute("value") ?? "");
    }
    for (const [name, value] of Object.entries(values)) {
      if (!body.has(name)) throw new Error(`No field ${name} at ${path}`);
      body.set(name, value);
    }
    return this.request(path, { method: "POST", body });
  }

  /** Logs in an existing user and returns the page of the website where it ends. */
  async logIn(username: string, next = "/admin", password = PASSWORD): Promise<URL> {
    const path = `/login?${new URLSearchParams({ next })}`;
    const response = await this.submit(path, { username, password });
    return new URL(response.headers.get("location") ?? path, this.#appUrl);
  }
}
