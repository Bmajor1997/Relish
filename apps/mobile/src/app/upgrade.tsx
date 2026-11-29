// The paywall route, opened after the 3 free photos, when a free account tries to save a 4th recipe, or when its free
// diet versions (5 with each photo) are used up, when a Premium tool (folders, planner, nutrition, pantry ideas, sync)
// is tapped, or from "See Premium" in Settings → Account.
import { router, useLocalSearchParams } from "expo-router";
import { Paywall } from "../paywall/Paywall";
import { PAYWALL_REASONS, type PaywallReason } from "../paywall/plans";

export default function Upgrade() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/saved"));
  const shown = PAYWALL_REASONS.includes(reason as PaywallReason) ? (reason as PaywallReason) : "photos";
  return <Paywall reason={shown} onClose={close} />;
}
