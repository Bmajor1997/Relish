// Light and dark themes. Large, high-contrast defaults, so the app is easy to read and every control is easy to hit.
// Screens read the current colours with useTheme(), and build their styles with useThemedStyles(create_styles).
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, type TextStyle, View } from "react-native";
import { pressed_style } from "./pressed";
import { type AccentColor, DARK_COLORS, LIGHT_COLORS, palette_for, type Palette, type Scheme } from "./palette";

/** Serif display font for titles (Fraunces, loaded in the root layout). Body text stays in the phone's own font. */
export const fonts = { display: "Fraunces_600SemiBold", displayMedium: "Fraunces_500Medium" };

export { type AccentColor, DARK_COLORS, LIGHT_COLORS, type Palette, type Scheme };

// Fixed-width digits everywhere, so totals and counters don't shift sideways as they change (1,093 → 1,111).
const DIGITS = { fontVariant: ["tabular-nums" as const] };

export function create_type(colors: Palette) {
  return StyleSheet.create({
    display: { ...DIGITS, color: colors.text, fontSize: 28, lineHeight: 34, fontFamily: fonts.display },
    title: { ...DIGITS, color: colors.text, fontSize: 24, lineHeight: 30, fontFamily: fonts.display },
    heading: { ...DIGITS, color: colors.text, fontSize: 20, lineHeight: 26, fontFamily: fonts.display, marginTop: 24, marginBottom: 8 },
    label: { ...DIGITS, color: colors.muted, fontSize: 12, fontWeight: "600", letterSpacing: 0.6 },
    body: { ...DIGITS, color: colors.text, fontSize: 16, lineHeight: 24 },
    muted: { ...DIGITS, color: colors.muted, fontSize: 14, lineHeight: 20 },
    error: { ...DIGITS, color: colors.danger, fontSize: 16, lineHeight: 24 },
  });
}

export type Theme = { scheme: Scheme; colors: Palette; type: ReturnType<typeof create_type> };

const DARK_THEME: Theme = { scheme: "dark", colors: DARK_COLORS, type: create_type(DARK_COLORS) };
// One theme object per look and accent, so screens only restyle when one of them changes.
const THEMES = new Map<string, Theme>();

/** The camera is always dark, like every phone camera, whatever the app's theme is. */
export const CAMERA_THEME = DARK_THEME;

export function theme_for(scheme: Scheme, accent: AccentColor = "coral"): Theme {
  const key = `${scheme}:${accent}`;
  let theme = THEMES.get(key);
  if (!theme) {
    const colors = palette_for(scheme, accent);
    theme = { scheme, colors, type: create_type(colors) };
    THEMES.set(key, theme);
  }
  return theme;
}

const ThemeContext = createContext<Theme>(DARK_THEME);

export function ThemeProvider({ scheme, accent = "coral", children }: { scheme: Scheme; accent?: AccentColor; children: ReactNode }) {
  return <ThemeContext.Provider value={theme_for(scheme, accent)}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/** Builds a screen's styles for the current theme, once per theme. Pass a function defined outside the component. */
export function useThemedStyles<T>(create_styles: (colors: Palette) => T): T {
  const { colors } = useTheme();
  return useMemo(() => create_styles(colors), [create_styles, colors]);
}

export function Button({
  label,
  onPress,
  variant = "primary",
  busy = false,
  disabled = false,
  hint,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  busy?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      // Disabled is neutral gray, never a faded accent (a dim coral reads as an error or a warning).
      style={({ pressed }) => [
        styles.button,
        disabled && !busy ? styles.disabled : primary ? styles.primary : styles.secondary,
        pressed_style(pressed),
      ]}
    >
      {busy ? (
        <ActivityIndicator color={primary ? colors.accentText : colors.text} />
      ) : (
        <Text style={[styles.label, { color: disabled ? colors.muted : primary ? colors.accentText : colors.text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

/**
 * A choice or filter chip. `removable` marks a filter that a second tap turns off: when selected it shows a ×, which
 * screen readers skip (they hear the name, "selected", and a hint that tapping removes it).
 */
export function Chip({
  label,
  selected,
  removable = false,
  onPress,
  onLongPress,
  hint,
  accessibility_label,
}: {
  label: string;
  selected?: boolean;
  removable?: boolean;
  onPress: () => void;
  /** A second action on a long press (the Log's "Log again" chips open the entry to change it first). */
  onLongPress?: () => void;
  hint?: string;
  /** What screen readers say, when it should differ from the label. */
  accessibility_label?: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const can_remove = removable && Boolean(selected);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibility_label ?? label}
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityHint={can_remove ? "Double-tap to remove this filter" : hint}
      accessibilityActions={onLongPress ? [{ name: "longpress", label: "Change it first" }] : undefined}
      onAccessibilityAction={onLongPress ? (event) => event.nativeEvent.actionName === "longpress" && onLongPress() : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: colors.accent, borderColor: colors.accent },
        pressed_style(pressed),
      ]}
    >
      <Text style={[styles.chipLabel, selected && { color: colors.accentText }]}>
        {label}
        {can_remove && (
          <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {" ×"}
          </Text>
        )}
      </Text>
    </Pressable>
  );
}

export function Notice({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "error" }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const style: TextStyle = tone === "error" ? type.error : type.muted;
  return (
    <View accessibilityLiveRegion="polite" style={styles.notice}>
      <Text style={style}>{children}</Text>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    button: { minHeight: 52, borderRadius: 26, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", marginTop: 12 },
    primary: { backgroundColor: colors.accent },
    secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    disabled: { backgroundColor: colors.raised },
    label: { fontSize: 16, fontWeight: "700" },
    chip: {
      minHeight: 48,
      paddingHorizontal: 16,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
      marginRight: 8,
      marginBottom: 8,
    },
    chipLabel: { color: colors.text, fontSize: 14, fontWeight: "600" },
    notice: { marginTop: 12 },
  });
