import { z } from "zod";

/** Body of every 4xx answer from the API: a message that can be shown to the user. */
export const errorResponseSchema = z.object({ error: z.string() });
