// The paywall route, opened after the 3 free photos, when a free account tries to save an 11th recipe or add a 4th of
// its own, or when its free diet versions (5 with each photo) are used up, when a Premium tool (folders, planner,
// nutrition, pantry ideas, sync) is tapped, or from "See Premium" in Settings → Account.
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { useCamera } from "../camera/CameraProvider";
import { Paywall } from "../paywall/Paywall";
import { PAYWALL_REASONS, type PaywallReason } from "../paywall/plans";

export default function Upgrade() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { refresh_allowance } = useCamera();
  // However the paywall is left, the plan is checked again, so a purchase made here counts straight away on the screen
  // that opened it (finishing a save past a free limit, say).
  useEffect(() => () => refresh_allowance(), [refresh_allowance]);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/saved"));
  const shown = PAYWALL_REASONS.includes(reason as PaywallReason) ? (reason as PaywallReason) : "photos";
  return <Paywall reason={shown} onClose={close} />;
}
