// The small label on a recipe card ("Vegetable-forward"), drawn under the photo so the picture, title and time stay
// clear. A leaf and the word together, so it never relies on colour or the icon alone. Screen readers hear it once,
// as part of the card's own label (the card passes it in), so the label itself is hidden from them.
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { breakable } from "./breakable";
import { useTheme } from "./theme";

/** `bare` draws only the leaf and word, for a strip that is already tinted (Home's photo cards). */
export function CardLabel({ label, bare = false }: { label: string; bare?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.label, !bare && [styles.pill, { backgroundColor: colors.accentTint }]]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="card-label"
    >
      <Ionicons name="leaf" size={12} color={colors.accentInk} />
      <Text style={[styles.text, { color: colors.accentInk }]}>{breakable(label)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" },
  pill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  // Wraps rather than cutting off at large text sizes.
  text: { fontSize: 12, lineHeight: 16, fontWeight: "700", flexShrink: 1 },
});
