import { connectedAppsResponseSchema, oauthConsentResponseSchema, oauthPublicClientSchema, type ConnectedApp } from "@liftlog/shared";
import { api } from "./api";

/** Apps connected through OAuth (Claude over MCP), and the consent that connects them. */

export const fetchConnectedApps = async (): Promise<ConnectedApp[]> => (await api.get("/api/connected-apps", connectedAppsResponseSchema)).apps;
export const disconnectApp = (clientId: string): Promise<void> => api.send("DELETE", `/api/connected-apps/${encodeURIComponent(clientId)}`);

/** Name of the app asking for access, or null if it has none. */
export const fetchOAuthClientName = async (clientId: string): Promise<string | null> =>
  (await api.get(`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`, oauthPublicClientSchema)).client_name ?? null;

/** Answer the consent page. Resolves to where the browser goes next. */
export const answerOAuthConsent = (body: { accept: boolean; scope: string; oauth_query: string }) =>
  api.send("POST", "/api/auth/oauth2/consent", body, oauthConsentResponseSchema);
