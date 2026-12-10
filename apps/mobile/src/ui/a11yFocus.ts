// Moves a screen reader's focus to an element after the app moves the page for the person (scrolling to a card they
// asked to see), so they land where sighted people are looking. Does nothing when no screen reader is on.
import * as ReactNative from "react-native";

export function focus_on(target: unknown) {
  try {
    const handle = ReactNative.findNodeHandle(target as Parameters<typeof ReactNative.findNodeHandle>[0]);
    if (handle) ReactNative.AccessibilityInfo.setAccessibilityFocus(handle);
  } catch {
    // Not available (tests, web): the scroll still happens.
  }
}
