import { authClient } from "./auth-client";
import { Home } from "./Home";
import { Login } from "./Login";

export function App() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return <div className="flex h-full items-center justify-center text-muted">Loading…</div>;
  return data ? <Home email={data.user.email} /> : <Login />;
}
