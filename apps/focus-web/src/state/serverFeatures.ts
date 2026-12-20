/**
 * What this server can do (GET /v1/features). Focus uses it for the coach,
 * which needs an AI key on the server. While it loads, everything counts as
 * available (nothing flickers away on a normal server).
 */
import { useQuery } from "@tanstack/react-query";
import type { ServerFeatures } from "@trevana/contracts";
import { useApi } from "./AppProvider";

const ALL: ServerFeatures = {
  email: true,
  browserNotifications: true,
  ntfy: true,
  texts: true,
  payments: true,
  coach: true,
  focusPayments: true,
  connector: true,
};

export function useServerFeatures(): ServerFeatures {
  const api = useApi();
  const features = useQuery({
    queryKey: ["serverFeatures"],
    queryFn: () => api.serverFeatures(),
    staleTime: Infinity,
  });
  return features.data ?? ALL;
}
