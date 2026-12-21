import { errorResponseSchema } from "@liftlog/shared";
import type { ZodType } from "zod";

/**
 * Client for the server-only endpoints (friends, invites, connected apps, pictures, notifications,
 * account settings). Everything a user logs goes to Dexie first and through `sync.ts` instead.
 */

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: Fetch = (input, init) => fetch(input, init);

/** The server answered, but not with a 2xx. A failed connection throws `fetch`'s own error instead. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** The API's own message, meant for the user, when it sent one. */
    readonly userMessage: string | null,
  ) {
    super(userMessage ?? `HTTP ${status}`);
    this.name = "ApiError";
  }
}

export type Method = "POST" | "PUT" | "DELETE";

async function request(fetchFn: Fetch, path: string, init: RequestInit): Promise<Response> {
  const res = await fetchFn(path, { credentials: "same-origin", ...init });
  if (res.ok) return res;
  const error = errorResponseSchema.safeParse(await res.json().catch(() => null));
  throw new ApiError(res.status, error.success ? error.data.error : null);
}

interface Send {
  /** `body` is sent as JSON, or as it is for a `Blob`. Without a schema the answer's body is ignored. */
  (method: Method, path: string, body?: unknown): Promise<void>;
  <T>(method: Method, path: string, body: unknown, schema: ZodType<T>): Promise<T>;
}

function withBody(method: Method, body: unknown): RequestInit {
  if (body === undefined) return { method };
  if (body instanceof Blob) return { method, headers: { "content-type": body.type }, body };
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/** Tests pass their own `fetch`. */
export function createApi(fetchFn: Fetch = defaultFetch) {
  const send = async (method: Method, path: string, body?: unknown, schema?: ZodType) => {
    const res = await request(fetchFn, path, withBody(method, body));
    return schema?.parse(await res.json());
  };
  return {
    /** The answer, checked against its shared schema. */
    get: async <T>(path: string, schema: ZodType<T>): Promise<T> => schema.parse(await (await request(fetchFn, path, {})).json()),
    send: send as Send,
  };
}

export const api = createApi();

/** What to tell the user: the API's own message, `fallback` for other refusals, `unreachable` when there was no usable answer. */
export function apiErrorText(e: unknown, fallback: string, unreachable: string): string {
  return e instanceof ApiError ? (e.userMessage ?? fallback) : unreachable;
}
