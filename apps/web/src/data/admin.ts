import {
  allInvitesResponseSchema,
  createInviteResponseSchema,
  invitesResponseSchema,
  meResponseSchema,
  type AllInvitesResponse,
  type CreateInviteResponse,
  type InvitesResponse,
  type MeResponse,
} from "@liftlog/shared";
import { api } from "./api";

/** The signed-in account as the server knows it (admin or not, profile picture version). */
export const fetchMe = (): Promise<MeResponse> => api.get("/api/me", meResponseSchema);

/** The user's own invites. */
export const fetchInvites = (): Promise<InvitesResponse> => api.get("/api/invites", invitesResponseSchema);
export const createInvite = (email: string): Promise<CreateInviteResponse> => api.send("POST", "/api/invites", { email }, createInviteResponseSchema);
export const removeInvite = (id: string): Promise<void> => api.send("DELETE", `/api/invites/${id}`);

/** Everyone's invites, admins only. */
export const fetchAllInvites = (): Promise<AllInvitesResponse> => api.get("/api/admin/invites", allInvitesResponseSchema);
export const setFriendsCanInvite = (friendsCanInvite: boolean): Promise<void> => api.send("PUT", "/api/admin/invites/settings", { friendsCanInvite });
