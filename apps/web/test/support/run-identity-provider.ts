import { startIdentityProvider } from "./identity-provider.ts";

// An identity provider for `pnpm dev`, which accepts every name with any password.
const appUrl = "http://localhost:3000";
const { issuer, clientId, clientSecret } = await startIdentityProvider({ appUrl, port: 3200 });

console.log(`
Identity provider for development. Start the website with these settings:

export APP_URL=${appUrl}
export AUTH_SECRET=only-for-development-only-for-development
export OIDC_ISSUER=${issuer}
export OIDC_CLIENT_ID=${clientId}
export OIDC_CLIENT_SECRET=${clientSecret}
export ADMIN_EMAILS=admin@example.org

Log in as "admin" to be an admin, or under any other name, with any password.
`);
