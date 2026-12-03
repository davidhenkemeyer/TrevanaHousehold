/**
 * An invitation someone opened before signing in: kept on this device so
 * that after signing in (or up) they land back on the join page.
 */
import { kv } from "@trevana/ui/client";

const KEY = "trevana.team.join";

export const pendingJoin = {
  get: () => kv.get(KEY),
  set: (token: string) => kv.set(KEY, token),
  clear: () => kv.remove(KEY),
};
