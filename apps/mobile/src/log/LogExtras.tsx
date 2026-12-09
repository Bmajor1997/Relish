// Under the daily tracker: protein, fiber, fruit and veg and water for today in one compact row that wraps at large
// text, with "+ 1 glass"; and the Monday-to-Sunday look-back in plain facts (no scores, grades or streaks).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { extras_parts, type ExtraTotals } from "../health/logFacts";
import { WATER_GLASS_FL_OZ } from "../health/rules";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";

export function LogExtrasRow({ totals, water, on_water }: { totals: ExtraTotals; water: number; on_water: () => void }) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const parts = extras_parts(totals, water);
  return (
    <View style={styles.panel} testID="log-extras">
      <View
        accessible
        accessibilityLabel={`Today: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}${totals.missing ? `. ${totals.missing} ${totals.missing === 1 ? "entry has" : "entries have"} no details` : ""}`}
        style={styles.parts}
      >
        {parts.map((p) => (
          <View key={p.key} style={styles.part}>
            <Text style={type.muted}>{p.label}</Text>
            <Text style={[type.body, { fontWeight: "600" }]}>{p.value}</Text>
          </View>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a glass of water"
        accessibilityHint={`Adds ${WATER_GLASS_FL_OZ} fl oz to today. You can undo it.`}
        onPress={on_water}
        style={({ pressed }) => [styles.glass, pressed && { opacity: 0.8 }]}
      >
        <Text style={[type.body, { color: colors.accentInk, fontWeight: "600" }]}>+ 1 glass</Text>
      </Pressable>
    </View>
  );
}

export function WeekLookBack({ facts }: { facts: string[] }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  if (!facts.length) return null;
  return (
    <View style={styles.panel} testID="week-look-back">
      <Text style={type.label} accessibilityRole="header">
        This week, Monday to Sunday
      </Text>
      {facts.map((fact) => (
        <Text key={fact} style={type.body}>
          {fact}
        </Text>
      ))}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    panel: { backgroundColor: colors.surface, padding: 16, borderRadius: 16, gap: 8, marginVertical: 8 },
    parts: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, rowGap: 8 },
    part: { minWidth: 72 },
    glass: { minHeight: 44, minWidth: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 4 },
  });
