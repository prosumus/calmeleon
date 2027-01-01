import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { Provider } from "oidc-provider";

/** What the identity provider says about somebody, next to their login name. */
export interface TestPerson {
  name?: string;
  email?: string;
  email_verified?: boolean;
}

export interface IdentityProvider {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** People by login name. Anybody else is `<login name>@example.org`, verified. */
  people: Map<string, TestPerson>;
  stop(): Promise<void>;
}

/**
 * Starts an OpenID Connect provider for tests and development. Its login form accepts every name
 * with any password.
 */
export async function startIdentityProvider({
  appUrl,
  port = 0,
}: {
  appUrl: string;
  port?: number;
}): Promise<IdentityProvider> {
  const people = new Map<string, TestPerson>();
  const client = { clientId: "calmeleon", clientSecret: "only-for-tests-and-development" };

  // The issuer contains the port, which is known only once the server listens.
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, "127.0.0.1", resolve);
  });
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const provider: Provider = new Provider(issuer, {
    clients: [
      {
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uris: [`${appUrl}/api/auth/callback/oidc`],
        token_endpoint_auth_method: "client_secret_post",
      },
    ],
    cookies: { keys: ["only-for-tests-and-development"] },
    claims: { openid: ["sub"], email: ["email", "email_verified"], profile: ["name"] },
    conformIdTokenClaims: false, // Many providers put the claims into the ID token.
    // Do not ask people whether calmeleon may see their name.
    loadExistingGrant: async ({ oidc }) => {
      const grant = new provider.Grant({
        clientId: oidc.client?.clientId,
        accountId: oidc.session?.accountId,
      });
      grant.addOIDCScope("openid email profile");
      await grant.save();
      return grant;
    },
    findAccount: (_context, login) => ({
      accountId: login,
      claims: () => ({
        sub: login,
        ...(people.get(login) ?? {
          name: login,
          email: `${login}@example.org`,
          email_verified: true,
        }),
      }),
    }),
  });
  const handle = provider.callback();
  server.on("request", (request, response) => void handle(request, response));

  return {
    issuer,
    ...client,
    people,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
