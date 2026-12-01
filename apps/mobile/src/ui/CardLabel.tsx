// The small green label on a recipe card ("Plant-packed"), drawn under the photo so the picture, title and time stay
// clear. White words on green, with a sparkle; the words carry the meaning, so it never relies on colour or the icon. Screen readers hear it once,
// as part of the card's own label (the card passes it in), so the label itself is hidden from them.
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { breakable } from "./breakable";
import { useTheme } from "./theme";

/** `bare` draws only the sparkle and words, for a strip that is already green (Home's photo cards). */
export function CardLabel({ label, bare = false }: { label: string; bare?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.label, !bare && [styles.pill, { backgroundColor: colors.fresh }]]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="card-label"
    >
      <Ionicons name="sparkles" size={12} color={colors.freshText} />
      <Text style={[styles.text, { color: colors.freshText }]}>{breakable(label)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" },
  pill: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  // Wraps rather than cutting off at large text sizes.
  text: { fontSize: 12, lineHeight: 16, fontWeight: "800", letterSpacing: 0.3, flexShrink: 1 },
});
