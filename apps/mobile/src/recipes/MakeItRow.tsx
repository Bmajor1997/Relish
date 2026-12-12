// The recipe page's "Make it" row: the versions that change the recipe itself (Lighter, Alcohol-free) as even cards
// under the health line. Each card has its icon on top, its name, and one short detail line ("153 cal (was 174)").
// Two cards share the width equally and match heights; one card spans the full width. Choosing one switches the page to
// that version, and the card shows as selected in the accent. A lock shows only when this person can't open it.
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { pressed_style } from "../ui/pressed";
import type { MakeItChip } from "./makeIt";
import { type Plan, version_locked } from "./premiumVersions";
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

/** A version's small icon, drawn the same way in the Make it cards and the Diet versions sheet. Decorative. */
export function VersionIcon({ icon, color, behind }: { icon: string; color: string; behind: string }) {
  if (icon === "no-drinks") return <NoDrinksIcon color={color} slash={behind} />;
  // Ionicons has no grain; this is the one icon from the bundled MaterialCommunityIcons set.
  if (icon === "no-gluten") return <MaterialCommunityIcons name="barley-off" size={22} color={color} accessible={false} />;
  return <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={color} accessible={false} />;
}

export function MakeItRow({
  chips,
  plan,
  busy,
  on_choose,
}: {
  chips: readonly MakeItChip[];
  /** The account's plan: a lock shows only on a Premium version a free account can't open. */
  plan: Plan;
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
          const lock = version_locked(chip, plan);
          return (
            <Pressable
              key={chip.key}
              testID={`make-it-${chip.key}`}
              accessibilityRole="button"
              accessibilityLabel={[chip.label, chip.detail, lock ? "Premium" : null].filter(Boolean).join(", ")}
              accessibilityHint={chip.selected ? "Shows the regular recipe" : lock ? "Opens Premium" : chip.hint}
              accessibilityState={{ selected: chip.selected, disabled: busy, busy }}
              disabled={busy}
              onPress={() => {
                tick_haptic();
                on_choose(chip);
              }}
              style={({ pressed }) => [
                styles.card,
                chip.selected && { backgroundColor: colors.accent, borderColor: colors.accent },
                pressed_style(pressed || busy),
              ]}
            >
              <View style={styles.top}>
                <VersionIcon icon={chip.icon} color={ink} behind={chip.selected ? colors.accent : colors.surface} />
                {lock && (
                  <Ionicons testID={`make-it-lock-${chip.key}`} name="lock-closed-outline" size={16} color={ink} accessible={false} />
                )}
              </View>
              <Text style={[styles.label, { color: ink }]}>{chip.label}</Text>
              {!!chip.detail && (
                <Text style={[styles.detail, { color: chip.selected ? colors.accentText : colors.muted }]}>{chip.detail}</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { gap: 8 },
    // Cards stretch to the tallest one's height (the row's default), so two cards always match.
    row: { flexDirection: "row", alignItems: "stretch", gap: 12 },
    card: {
      flex: 1,
      flexBasis: 0,
      minHeight: 44,
      minWidth: 44,
      gap: 4,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 24, marginBottom: 4 },
    label: { fontSize: 16, lineHeight: 20, fontWeight: "700" },
    detail: { fontSize: 14, lineHeight: 20 },
  });
