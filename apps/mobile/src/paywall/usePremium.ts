// Whether the signed-in account has Premium, as the server says (it checks RevenueCat), and a guard for Premium
// tools: a free account is shown the paywall for that tool instead. The server checks again on every Premium request.
import { router } from "expo-router";
import { useCallback } from "react";
import { useApp } from "../AppContext";
import { useCamera } from "../camera/CameraProvider";
import type { PaywallReason } from "./plans";

export function usePremium() {
  const { api } = useApp();
  // null photos left means a subscriber; undefined means not known yet.
  const { photosLeft } = useCamera();
  const premium = photosLeft === undefined ? undefined : photosLeft === null;
  const check = useCallback(
    async () => (photosLeft !== undefined ? photosLeft === null : (await api.allowance()).premium),
    [api, photosLeft],
  );
  /** True for Premium; otherwise opens the paywall for `reason` and returns false. Throws if the plan can't be checked. */
  const require_premium = useCallback(
    async (reason: PaywallReason) => {
      if (await check()) return true;
      router.push({ pathname: "/upgrade", params: { reason } });
      return false;
    },
    [check],
  );
  return { premium, check, require_premium };
}
