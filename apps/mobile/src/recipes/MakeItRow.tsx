// The recipe page's "Make it" row: large, clearly tappable version chips with icons, in one horizontal row right under
// Prep, Cook and Serves. Choosing one switches the page to that version; the chip then shows as selected. Premium
// versions show a small lock for free accounts and keep the existing Premium path.
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import type { MakeItChip } from "./makeIt";
import { tick_haptic } from "../ui/haptics";

/** A wine glass with a line through it: "no drinks". Ionicons has no such icon. */
function NoDrinksIcon({ color, slash }: { color: string; slash: string }) {
  return (
    <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name="wine-outline" size={20} color={color} accessible={false} />
      <View
        style={{
          position: "absolute",
          width: 26,
          height: 2.5,
          borderRadius: 2,
          backgroundColor: color,
          borderWidth: 0.5,
          borderColor: slash,
          transform: [{ rotate: "-45deg" }],
        }}
      />
    </View>
  );
}

export function MakeItRow({
  chips,
  locked,
  busy,
  on_choose,
}: {
  chips: readonly MakeItChip[];
  /** A free account: Premium versions show a lock. */
  locked: boolean;
  busy: boolean;
  on_choose: (chip: MakeItChip) => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const changes = chips.filter((chip) => chip.key === "lighter" || chip.key === "non-alcoholic");
  if (!changes.length) return null;
  return (
    <View style={styles.wrap} testID="make-it">
      <Text style={type.heading} accessibilityRole="header">
        Make it
      </Text>
      <View style={styles.row}>
        {changes.map((chip) => {
          const ink = chip.selected ? colors.accentText : colors.text;
          const lock = locked && chip.premium;
          return (
            <Pressable
              key={chip.key}
              testID={`make-it-${chip.key}`}
              accessibilityRole="button"
              accessibilityLabel={[chip.label, chip.detail, lock ? "Premium" : null].filter(Boolean).join(", ")}
              accessibilityHint={chip.selected ? "Shows the regular recipe" : chip.hint}
              accessibilityState={{ selected: chip.selected, disabled: busy, busy }}
              disabled={busy}
              onPress={() => {
                tick_haptic();
                on_choose(chip);
              }}
              style={({ pressed }) => [
                styles.chip,
                chip.selected && { backgroundColor: colors.accent, borderColor: colors.accent },
                (pressed || busy) && { opacity: 0.75 },
              ]}
            >
              {chip.icon === "no-drinks" ? (
                <NoDrinksIcon color={ink} slash={chip.selected ? colors.accent : colors.surface} />
              ) : chip.icon === "no-gluten" ? (
                // Ionicons has no grain; this is the one icon from the bundled MaterialCommunityIcons set.
                <MaterialCommunityIcons name="barley-off" size={22} color={ink} accessible={false} />
              ) : (
                <Ionicons name={chip.icon as keyof typeof Ionicons.glyphMap} size={20} color={ink} accessible={false} />
              )}
              <View style={styles.copy}>
                <Text style={[styles.label, { color: ink }]}>{chip.label}</Text>
                {!!chip.detail && (
                  <Text style={[styles.detail, { color: chip.selected ? colors.accentText : colors.muted }]}>{chip.detail}</Text>
                )}
              </View>
              {lock && <Ionicons name="lock-closed" size={14} color={ink} accessible={false} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { marginTop: 16, gap: 8 },
    row: { flexDirection: "row", gap: 12 },
    chip: {
      flex: 1,
      minHeight: 88,
      minWidth: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    copy: { flex: 1, gap: 4 },
    label: { fontSize: 16, fontWeight: "700" },
    detail: { fontSize: 14, lineHeight: 18 },
  });
