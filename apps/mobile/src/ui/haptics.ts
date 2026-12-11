// Light touch feedback: a tick when choosing something, a soft double tap when something is done. Never required to
// use the app, always silent on failure, off while the phone's Reduce motion is on (with the rest of the app's motion),
// and the phone's own vibration settings decide whether it is felt at all.
import * as Haptics from "expo-haptics";
import { AccessibilityInfo } from "react-native";

let reduce_motion = false;
try {
  AccessibilityInfo.isReduceMotionEnabled()
    .then((on) => (reduce_motion = on))
    .catch(() => {});
  AccessibilityInfo.addEventListener("reduceMotionChanged", (on: boolean) => (reduce_motion = on));
} catch {
  // No accessibility info (tests, or a platform without it): haptics stay on.
}

/** A choice changed: a version chip, a portion, a tab. */
export function tick_haptic(): void {
  if (!reduce_motion) Haptics.selectionAsync().catch(() => {});
}

/** Something was done: logged, saved. */
export function done_haptic(): void {
  if (!reduce_motion) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
