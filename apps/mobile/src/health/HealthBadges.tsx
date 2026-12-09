// Factual badges as small outlined words ("High protein", "Low sugar"). The words carry the meaning, never a color or
// an icon, and they wrap at large text sizes. On a card they are spoken as part of the card's own label, so the badges
// themselves are hidden from screen readers there; on the recipe page each is read with what it means.
import { StyleSheet, Text, View } from "react-native";
import { breakable } from "../ui/breakable";
import { useTheme } from "../ui/theme";
import { BADGE_LABELS, BADGE_MEANINGS, type Badge } from "./badges";

/** The badges under a card's title: at most two, already chosen by card_badges. */
export function CardBadges({ badges }: { badges: readonly Badge[] }) {
  const { colors } = useTheme();
  if (!badges.length) return null;
  return (
    <View
      style={styles.row}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="card-badges"
    >
      {badges.map((badge) => (
        <View key={badge} style={[styles.pill, { borderColor: colors.border }]}>
          <Text style={[styles.text, { color: colors.text }]}>{breakable(BADGE_LABELS[badge])}</Text>
        </View>
      ))}
    </View>
  );
}

/** Every badge on the recipe page, each with what it means. */
export function RecipeBadges({ badges }: { badges: readonly Badge[] }) {
  const { colors, type } = useTheme();
  if (!badges.length) return null;
  return (
    <View testID="recipe-badges" style={{ gap: 6, marginTop: 12 }}>
      <View style={styles.row}>
        {badges.map((badge) => (
          <View
            key={badge}
            accessible
            accessibilityLabel={`${BADGE_LABELS[badge]}. ${BADGE_MEANINGS[badge]}`}
            style={[styles.pill, { borderColor: colors.border }]}
          >
            <Text style={[styles.text, { color: colors.text }]}>{breakable(BADGE_LABELS[badge])}</Text>
          </View>
        ))}
      </View>
      <Text style={type.muted}>{"From this recipe's own numbers, per serving."}</Text>
    </View>
  );
}

/** A card's spoken badges: ", high protein, fiber-rich". */
export const spoken_badges = (badges: readonly Badge[]): string => badges.map((b) => `, ${BADGE_LABELS[b].toLowerCase()}`).join("");

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3, maxWidth: "100%" },
  text: { fontSize: 12, lineHeight: 16, fontWeight: "700", flexShrink: 1 },
});
