import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { passkeyClient } from "@better-auth/passkey/client";
import { magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same origin: /api is proxied to the API (Vite in dev, Render rewrite in prod).
export const authClient = createAuthClient({
  basePath: "/api/auth",
  // oauthProviderClient adds the signed OAuth query to sign-in/consent requests on /oauth/* pages.
  plugins: [magicLinkClient(), passkeyClient(), oauthProviderClient()],
});
