/** Parse a comma-separated allowlist into normalized emails. */
export function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0),
  );
}

export function isEmailAllowed(allowlist: Set<string>, email: string): boolean {
  return allowlist.has(email.trim().toLowerCase());
}
