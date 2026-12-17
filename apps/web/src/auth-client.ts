import { passkeyClient } from "@better-auth/passkey/client";
import { magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same origin: /api is proxied to the API (Vite in dev, Render rewrite in prod).
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [magicLinkClient(), passkeyClient()],
});
