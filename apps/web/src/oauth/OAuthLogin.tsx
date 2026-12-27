import { useEffect } from "react";
import { Login } from "../Login";
import { useSessionCheck } from "../session";
import { resumeAuthorize } from "./flow";

/** loginPage for OAuth: sign in, then continue the authorization request. */
export function OAuthLogin() {
  const { data, isPending } = useSessionCheck();
  useEffect(() => {
    if (data) resumeAuthorize();
  }, [data]);
  if (isPending || data) return <div className="flex h-full items-center justify-center text-muted">Continuing…</div>;
  return <Login oauth />;
}
