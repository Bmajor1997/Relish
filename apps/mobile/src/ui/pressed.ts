// The one pressed look for every tappable card, row and button: a dip in opacity. It's a change of shade, not
// movement, so it stays the same with Reduce motion on.
import type { ViewStyle } from "react-native";

export const PRESSED_OPACITY = 0.7;

/** The style a Pressable adds while it's held down: `style={({ pressed }) => [styles.row, pressed_style(pressed)]}`. */
export function pressed_style(pressed: boolean): ViewStyle | null {
  return pressed ? { opacity: PRESSED_OPACITY } : null;
}
