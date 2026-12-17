import { z } from "zod";

/** Apps (MCP clients such as Claude) the user has given access via OAuth. */
export const connectedAppSchema = z.object({
  clientId: z.string(),
  name: z.string(),
  scopes: z.array(z.string()),
  connectedAt: z.iso.datetime(),
});
export type ConnectedApp = z.infer<typeof connectedAppSchema>;

export const connectedAppsResponseSchema = z.object({ apps: z.array(connectedAppSchema) });
