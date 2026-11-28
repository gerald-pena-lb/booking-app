/** In-memory list of prospects routed to NURTURE (no call booked). Swap for a Supabase table later. */
export type Lead = { name: string; at: number; output: string };
const g = globalThis as unknown as { __leads?: Lead[] };
export const leads = (): Lead[] => (g.__leads ??= []);
