// The amount and the "when" controls shared by "Add to log" and the entry screen. Amounts move in quarters (¼, ½, ¾,
// 1, 1¼…); the time moves in 15-minute steps and the day one day at a time, with "Now" to reset. No date picker
// package is needed, and every control is a plain labelled button for screen readers.
import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { day_label } from "../planner/mealPlan";
import type { Kind } from "../recipes/types";
import { pressed_style } from "../ui/pressed";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { amount_label, at_date, clean_amount, local_at, MAX_AMOUNT, MIN_AMOUNT } from "./portionLog";
import { tick_haptic } from "../ui/haptics";

const QUICK = [0.5, 1, 1.5, 2];

/** "Today, 7:30 PM", "Yesterday, 12:15 PM", "Mon, Dec 1, 8:00 AM". */
export function when_label(at: string, now: Date): string {
  const date = at_date(at);
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day_label(at.slice(0, 10), now)}, ${time}`;
}

/**
 * Moves a stored time by minutes (a day is 1440), never past now. It steps the clock on the wall, not elapsed time, so
 * "a day later" keeps the time of day across a daylight-saving change. Where that lands on a time the clock skips (or
 * would step the wrong way through the repeated hour), it falls back to elapsed time, so each tap still moves the
 * right way.
 */
export function shift_at(at: string, minutes: number, now: Date): string {
  const from = at_date(at);
  const days = Math.trunc(minutes / 1440);
  let next = new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate() + days,
    from.getHours(),
    from.getMinutes() + (minutes - days * 1440),
  );
  const wrong_way = minutes > 0 ? next.getTime() <= from.getTime() : next.getTime() >= from.getTime();
  if (minutes !== 0 && wrong_way) next = new Date(from.getTime() + minutes * 60000);
  return local_at(next.getTime() > now.getTime() ? now : next);
}

function Step({ icon, label, onPress, disabled }: { icon: "remove" | "add"; label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.step, (pressed || disabled) && { opacity: 0.5 }]}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

export function AmountControl({ kind, amount, on_change }: { kind: Kind; amount: number; on_change: (n: number) => void }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const word = kind === "cocktail" ? "drinks" : "servings";
  return (
    <View>
      <Text style={type.label}>{kind === "cocktail" ? "How many drinks" : "How much"}</Text>
      <View style={styles.row}>
        <Step
          icon="remove"
          label={`Fewer ${word}`}
          disabled={amount <= MIN_AMOUNT}
          onPress={() => on_change(clean_amount(amount - 0.25))}
        />
        <Text style={styles.value} accessibilityLiveRegion="polite" testID="log-amount">
          {amount_label(kind, amount)}
        </Text>
        <Step icon="add" label={`More ${word}`} disabled={amount >= MAX_AMOUNT} onPress={() => on_change(clean_amount(amount + 0.25))} />
      </View>
      <View style={styles.chips}>
        {QUICK.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityState={{ selected: amount === n }}
            accessibilityLabel={amount_label(kind, n)}
            onPress={() => {
              if (amount !== n) tick_haptic();
              on_change(n);
            }}
            style={[styles.chip, amount === n && { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.chipText, amount === n && { color: colors.accentText }]}>{amount_label(kind, n)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function WhenControl({ at, now, on_change, on_now }: { at: string; now: Date; on_change: (at: string) => void; on_now?: () => void }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const latest = at >= local_at(now);
  return (
    <View>
      <View style={styles.row}>
        <Step icon="remove" label="A day earlier" onPress={() => on_change(shift_at(at, -1440, now))} />
        <Text style={type.muted}>Day</Text>
        <Step icon="add" label="A day later" disabled={latest} onPress={() => on_change(shift_at(at, 1440, now))} />
        <View style={{ width: 12 }} />
        <Step icon="remove" label="15 minutes earlier" onPress={() => on_change(shift_at(at, -15, now))} />
        <Text style={type.muted}>Time</Text>
        <Step icon="add" label="15 minutes later" disabled={latest} onPress={() => on_change(shift_at(at, 15, now))} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Set to now"
        onPress={on_now ?? (() => on_change(local_at(now)))}
        style={{ paddingVertical: 8 }}
      >
        <Text style={styles.link}>Now</Text>
      </Pressable>
    </View>
  );
}

/**
 * A quiet text button in the normal text colour (palette.ts: the accent is kept for the primary button). With an
 * `icon` it leads with a small muted icon (the Today card's "Edit goal" and "This week").
 */
export function LogTextAction({
  label,
  on_press,
  hint,
  icon,
}: {
  label: string;
  on_press: () => void;
  hint?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={on_press}
      style={({ pressed }) => [styles.action, icon && styles.pill, pressed_style(pressed)]}
    >
      {icon && <Ionicons name={icon} size={18} color={colors.muted} accessible={false} importantForAccessibility="no" />}
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

export function CompactLogTime({ at, on_change }: { at: string | null; on_change: (at: string | null) => void }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [expanded, set_expanded] = useState(false);
  const now = new Date();
  const label = at === null ? "Now" : when_label(at, now);
  return (
    <View style={styles.time}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`When: ${label}`}
        accessibilityLiveRegion="polite"
        accessibilityState={{ expanded }}
        onPress={() => set_expanded(!expanded)}
        style={styles.timeRow}
      >
        <Ionicons name="time-outline" size={20} color={colors.muted} accessible={false} />
        {/* Keeps its whole word with large text; the day and time beside it take a second line instead. */}
        <Text style={[type.body, { flexGrow: 1, flexShrink: 0 }]} testID="log-when-label">
          When
        </Text>
        {/* The one place the day and time are written. The row says them again as the buttons below change them. */}
        <Text style={[type.muted, { flexShrink: 1, textAlign: "right" }]} testID="log-when">
          {label}
        </Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} accessible={false} />
      </Pressable>
      {expanded && <WhenControl at={at ?? local_at(now)} now={now} on_change={on_change} on_now={() => on_change(null)} />}
    </View>
  );
}

export function LogInput({
  label,
  value,
  on_change,
  numeric = false,
  placeholder,
  auto_focus = false,
  label_action,
  select_all = false,
}: {
  label: string;
  value: string;
  on_change: (next: string) => void;
  numeric?: boolean;
  placeholder?: string;
  auto_focus?: boolean;
  label_action?: React.ReactNode;
  select_all?: boolean;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.field}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={[type.label, { flex: 1, flexShrink: 1 }]}>{label}</Text>
        {label_action && <View style={{ flexShrink: 0 }}>{label_action}</View>}
      </View>
      <TextInput
        accessibilityLabel={label}
        autoFocus={auto_focus}
        selectTextOnFocus={select_all}
        value={value}
        onChangeText={on_change}
        keyboardType={numeric ? "number-pad" : "default"}
        maxLength={numeric ? 5 : 120}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

export function PortionCaloriesInput({
  value,
  estimate,
  on_change,
  auto_focus,
  at_least = false,
}: {
  value: string;
  estimate: number | null;
  on_change: (next: string) => void;
  auto_focus?: boolean;
  at_least?: boolean;
}) {
  const { type } = useTheme();
  return (
    <>
      <LogInput
        label="Calories for this portion"
        value={value}
        on_change={on_change}
        numeric
        auto_focus={auto_focus}
        placeholder={estimate === null ? "Unknown" : String(estimate)}
      />
      <Text style={type.muted}>
        {estimate === null
          ? "Leave blank if you don't know."
          : `${at_least ? "At least" : "Estimated"} ${estimate.toLocaleString()} calories for this portion. Type a number to replace the estimate.`}
      </Text>
    </>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    action: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
    // With an icon: a quiet text button (icon and label, no outline), so a row of them reads as one set of actions.
    pill: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 4 },
    time: { marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
    timeRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 },
    field: { gap: 8, marginTop: 12 },
    input: {
      minHeight: 48,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      color: colors.text,
      backgroundColor: colors.surface,
      fontSize: 16,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
    step: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    value: { color: colors.text, fontSize: 18, fontWeight: "700", minWidth: 120, textAlign: "center" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
    chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.surface, justifyContent: "center" },
    chipText: { color: colors.text, fontWeight: "600" },
    link: { color: colors.text, fontWeight: "600", fontSize: 16 },
  });
