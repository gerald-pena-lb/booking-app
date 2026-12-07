/**
 * Best-effort sliding-window rate limit, in server memory.
 * On Vercel each serverless instance has its own memory, so this slows abuse down but is not a hard cap.
 * Swap the Map for a shared store (Supabase or Upstash) when a database is attached.
 */
export type Limiter = { hit(key: string, now?: number): boolean };

export function createLimiter(max: number, windowMs: number): Limiter {
  const hits = new Map<string, number[]>();
  return {
    /** Records a request. Returns false if `key` is over the limit (the request is not counted). */
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k); // keep memory bounded
      return true;
    },
  };
}

/** Caller's IP from the proxy headers Vercel sets (first hop), or a shared bucket if unknown. */
export function clientKey(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}
