import { createInviteResponseSchema, invitesResponseSchema, meResponseSchema, type CreateInviteResponse, type Invite, type MeResponse } from "@liftlog/shared";
import { api } from "./api";

/** The signed-in account as the server knows it (admin or not, profile picture version). */
export const fetchMe = (): Promise<MeResponse> => api.get("/api/me", meResponseSchema);

/** Invites, admins only. */
export const fetchInvites = async (): Promise<Invite[]> => (await api.get("/api/admin/invites", invitesResponseSchema)).invites;
export const createInvite = (email: string): Promise<CreateInviteResponse> => api.send("POST", "/api/admin/invites", { email }, createInviteResponseSchema);
export const removeInvite = (id: string): Promise<void> => api.send("DELETE", `/api/admin/invites/${id}`);
