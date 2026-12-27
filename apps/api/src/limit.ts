/**
 * At most `max` calls per key in `windowMs`, counted in memory: the API is one small instance, and a
 * restart forgetting the counts is fine for keeping a mistake or a prank from using up the email quota.
 */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const calls = new Map<string, number[]>();
  return (key: string): boolean => {
    const since = now() - windowMs;
    for (const [k, times] of calls) if (times[times.length - 1]! <= since) calls.delete(k);
    const recent = (calls.get(key) ?? []).filter((t) => t > since);
    if (recent.length >= max) return false;
    calls.set(key, [...recent, now()]);
    return true;
  };
}
