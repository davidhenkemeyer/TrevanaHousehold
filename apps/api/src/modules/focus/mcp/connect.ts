/**
 * Focus's check for connecting an AI app (modules/oauth's consent screen):
 * the person must have started Focus, which is where they confirmed they're
 * 18 or older.
 */
import type { Deps } from "../../../deps.js";
import type { CanConnect } from "../../oauth/service.js";

export function focusCanConnect(deps: Pick<Deps, "db">): CanConnect {
  return async (userId) => {
    const profile = await deps.db.focusProfile.findUnique({
      where: { userId },
      select: { userId: true },
    });
    return profile ? null : "Start Trevana Focus first, then connect it.";
  };
}
