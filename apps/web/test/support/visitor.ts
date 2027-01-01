/** Somebody with a browser: keeps cookies, follows redirects and fills in the login form. */
export class Visitor {
  readonly #appUrl: string;
  readonly #cookies = new Map<string, Map<string, string>>();

  constructor(appUrl: string) {
    this.#appUrl = appUrl;
  }

  /** The cookies for the website, as sent in a header. */
  get cookie(): string {
    return this.#cookiesFor(this.#appUrl);
  }

  /** One request, without following a redirect. Paths belong to the website. */
  async request(target: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(target, this.#appUrl);
    const response = await fetch(url, {
      ...init,
      redirect: "manual",
      headers: { cookie: this.#cookiesFor(url.origin) },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split(";");
      const [name = "", ...value] = pair.split("=");
      const jar = this.#cookies.get(url.origin) ?? new Map<string, string>();
      this.#cookies.set(url.origin, jar);
      if (attributes.some((attribute) => /^\s*(max-age=0|expires=.* 1970 .*)$/i.test(attribute))) {
        jar.delete(name);
      } else {
        jar.set(name, value.join("="));
      }
    }
    return response;
  }

  /** Logs in under this name and returns the page of the website where it ends. */
  async logIn(login: string, next = "/admin"): Promise<URL> {
    let url = new URL("/login/start", this.#appUrl);
    let response = await this.request(url.href, {
      method: "POST",
      body: new URLSearchParams({ next }),
    });
    for (let step = 0; step < 20; step++) {
      const location = response.headers.get("location");
      if (location !== null) {
        url = new URL(location, url);
        if (url.origin === this.#appUrl && !url.pathname.startsWith("/api/")) return url;
        response = await this.request(url.href);
      } else {
        const action = /<form[^>]* action="([^"]+)"/.exec(await response.text())?.[1];
        if (action === undefined) throw new Error(`No login form at ${url.href}`);
        url = new URL(action, url);
        response = await this.request(url.href, {
          method: "POST",
          body: new URLSearchParams({ prompt: "login", login, password: "any" }),
        });
      }
    }
    throw new Error("The login does not end");
  }

  #cookiesFor(origin: string): string {
    return [...(this.#cookies.get(origin) ?? [])].map((pair) => pair.join("=")).join("; ");
  }
}
