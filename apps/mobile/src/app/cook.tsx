// Cooking mode: one step at a time in large text, with only what that step needs. Back and Next stay in the same place at
// the bottom, a running timer follows from step to step, and the whole ingredient list is one tap away.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  Vibration,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { session_key_of, useCookSession, type CookTimer } from "../cook/cookSession";
import { clock_text, shared_ingredients, step_ingredients, step_minutes, step_parts, timer_name } from "../cook/steps";
import { possible_allergen_line } from "../recipes/allergenRisk";
import { format_ingredient } from "../recipes/format";
import { scale_amount } from "../recipes/scale";
import { step_amounts_note } from "../recipes/stepAmounts";
import type { Recipe } from "../recipes/types";
import { KitchenSheet } from "../ui/KitchenHeader";
import { pressed_style } from "../ui/pressed";
import { Button, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useKeyboardHeight } from "../ui/useKeyboardHeight";

export default function CookScreen() {
  const { current, user } = useApp();
  const { servings } = useLocalSearchParams<{ servings?: string }>();
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  if (!current || current.status !== "ready")
    return (
      <View style={{ flex: 1, padding: 20, paddingTop: insets.top + 20, backgroundColor: colors.background }}>
        <Text style={type.body}>Open a recipe to start cooking.</Text>
        <Button label="Go back" onPress={() => router.back()} />
      </View>
    );
  const { recipe } = current;
  const key = session_key_of(current.kind, recipe, user?.uid);
  return (
    <Cooking key={key} session_key={key} recipe={recipe} servings={Math.max(1, Math.min(50, Number(servings) || recipe.servings || 1))} />
  );
}

/** What a timer is called, aloud and on screen: "Step 4, 1 hr". */
const timer_label = (timer: CookTimer) => `Step ${timer.step + 1}, ${timer_name(timer.minutes)}`;
const seconds_left = (timer: CookTimer, now: number) => Math.max(0, Math.ceil((timer.ends - now) / 1000));

function Cooking({ session_key, recipe, servings }: { session_key: string; recipe: Recipe; servings: number }) {
  // The phone stays awake for as long as this screen is open: hands are busy and often wet.
  useKeepAwake("cooking-mode");
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard_height = useKeyboardHeight();
  const { steps, ingredients } = recipe;
  const { session, change, add_timer, finish } = useCookSession(session_key, steps.length, ingredients.length);
  const { step, checked, timers } = session;
  const [sheet, set_sheet] = useState<"ingredients" | "timer" | null>(null);
  const [minutes, set_minutes] = useState("5");
  const [now, set_now] = useState(() => Date.now());
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const rung = useRef(new Set<number>());

  useEffect(() => {
    if (!timers.length) return;
    const tick = () => {
      const time = Date.now();
      set_now(time);
      for (const timer of timers) {
        if (timer.ends > time || rung.current.has(timer.id)) continue;
        rung.current.add(timer.id);
        Vibration.vibrate([0, 500, 300, 500, 300, 500]);
        AccessibilityInfo.announceForAccessibility(`Time's up. ${timer_label(timer)}.`);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timers]);

  const factor = servings / (recipe.servings || 1);
  const amount_of = (index: number) => {
    const { amount, unit } = ingredients[index];
    return [scale_amount(amount, factor), unit].filter((part) => part.trim()).join(" ");
  };
  const last = step >= steps.length - 1;
  const here = step_ingredients(steps, ingredients)[step] ?? [];
  const shared = shared_ingredients(steps, ingredients);
  const times = step_minutes(steps[step] ?? "");
  const steps_note = step_amounts_note(steps.slice(step, step + 1), recipe.servings, servings);
  const may_contain = possible_allergen_line(recipe);
  const allergens = `Allergens: ${recipe.allergens.length ? recipe.allergens.join(", ") : "None listed"}. Check ingredient labels if allergies matter.`;
  // Whole minutes only: "0" or "0.5" would finish the moment it starts.
  const typed = Math.floor(Number(minutes));
  const typed_ok = typed >= 1 && typed <= 999;

  const go = (to: number) => {
    change(() => ({ step: to }));
    page.current?.scrollTo({ y: 0, animated: false });
  };
  const start_timer = (length: number) => {
    add_timer(length);
    AccessibilityInfo.announceForAccessibility(`${timer_name(length)} timer started`);
  };
  const stop_timer = (id: number) => change((old) => ({ timers: old.timers.filter((timer) => timer.id !== id) }));
  const done = () => {
    const leave = () => {
      finish();
      router.back();
    };
    if (!timers.some((timer) => seconds_left(timer, now) > 0)) return leave();
    Alert.alert("A timer is still running", "Finishing stops it.", [
      { text: "Keep cooking", style: "cancel" },
      { text: "Finish", onPress: leave },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close cooking"
          accessibilityHint="Keeps your step and timers"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.round, pressed_style(pressed)]}
        >
          <Ionicons name="close" size={24} color={colors.text} accessible={false} />
        </Pressable>
        <Text style={styles.name} accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.5}>
          {recipe.title}
        </Text>
        {ingredients.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="All ingredients"
            onPress={() => set_sheet("ingredients")}
            style={({ pressed }) => [styles.round, pressed_style(pressed)]}
          >
            <Ionicons name="list" size={24} color={colors.text} accessible={false} />
          </Pressable>
        ) : (
          <View style={{ width: 48 }} />
        )}
      </View>
      {steps.length > 0 && (
        <>
          <View style={styles.progress} accessible={false} importantForAccessibility="no-hide-descendants" testID="cook-progress">
            {steps.map((_, i) => (
              <View key={i} style={[styles.part, i <= step && { backgroundColor: colors.accentInk }]} />
            ))}
          </View>
          <Text style={[type.muted, styles.count]}>{`Step ${step + 1} of ${steps.length}`}</Text>
        </>
      )}

      <ScrollView ref={page} style={{ flex: 1 }} contentContainerStyle={styles.page}>
        <Text style={styles.step} accessibilityLiveRegion="polite" testID="cook-step">
          {steps[step]
            ? step_parts(steps[step]).map((part, i) =>
                part.time ? (
                  <Text key={i} style={{ fontWeight: "800" }}>
                    {part.text}
                  </Text>
                ) : (
                  part.text
                ),
              )
            : "No steps available."}
        </Text>
        {!!steps_note && <Text style={[type.muted, { marginTop: 12 }]}>{steps_note}</Text>}
        {here.length > 0 && (
          <View testID="cook-step-ingredients">
            <Text style={[type.muted, styles.label]} accessibilityRole="header">
              For this step
            </Text>
            <View style={styles.card}>
              {here.map((index, i) => {
                const { item } = ingredients[index];
                const amount = amount_of(index);
                // "1/4 cup" of the 2 1/4 cups is in the step's own words; the list only knows the recipe's total.
                const total = amount && shared.has(index) ? `${amount} in the whole recipe` : "";
                return (
                  <View
                    key={index}
                    accessible
                    accessibilityLabel={total ? `${item}. ${total}` : `${amount} ${item}`.trim()}
                    style={[styles.line, i > 0 && styles.divided]}
                  >
                    {!!amount && !total && <Text style={styles.amount}>{amount}</Text>}
                    <View style={styles.itemBox}>
                      <Text style={styles.item}>{item}</Text>
                      {!!total && <Text style={type.muted}>{total}</Text>}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}
        {times.map((length) => (
          <Pressable
            key={length}
            accessibilityRole="button"
            accessibilityLabel={`Start ${timer_name(length)} timer`}
            onPress={() => start_timer(length)}
            style={({ pressed }) => [styles.timer, pressed_style(pressed)]}
          >
            <Ionicons name="timer-outline" size={22} color={colors.text} accessible={false} />
            <Text style={styles.timerText}>{`Start ${timer_name(length)} timer`}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={times.length ? "Set a different timer" : "Set a timer"}
          onPress={() => set_sheet("timer")}
          style={({ pressed }) => [styles.link, pressed_style(pressed)]}
        >
          <Text style={[type.muted, styles.linkText]}>{times.length ? "Set a different timer" : "Set a timer"}</Text>
        </Pressable>
        {/* The allergens are on the recipe's page too; here they open the recipe, before anything is cooked. */}
        {step === 0 && (
          <>
            <Text style={type.muted}>{allergens}</Text>
            {!!may_contain && <Text style={type.muted}>{may_contain}</Text>}
          </>
        )}
      </ScrollView>

      {/* Soonest first. Many timers scroll in their own part, so the step and Back and Next always keep their room. */}
      {timers.length > 0 && (
        <ScrollView testID="cook-timers" style={{ flexGrow: 0, flexShrink: 0, maxHeight: Math.round(height * 0.3) }}>
          {[...timers]
            .sort((a, b) => a.ends - b.ends)
            .map((timer) => {
              const left = seconds_left(timer, now);
              return (
                <View key={timer.id} style={styles.running} testID="cook-timer">
                  {/* Read when someone moves to it. It isn't announced each second. */}
                  <View
                    style={styles.runningText}
                    accessible
                    accessibilityLabel={left ? `${timer_label(timer)} timer, ${clock_text(left)} left` : `Time's up. ${timer_label(timer)}`}
                  >
                    <Text style={styles.clock}>{left ? clock_text(left) : "Time's up!"}</Text>
                    <Text style={[type.muted, { flexShrink: 1 }]}>{timer_label(timer)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={left ? `Stop ${timer_label(timer)} timer` : `Dismiss ${timer_label(timer)} timer`}
                    onPress={() => stop_timer(timer.id)}
                    style={({ pressed }) => [styles.stop, pressed_style(pressed)]}
                  >
                    <Text style={[type.body, styles.linkText]}>{left ? "Stop" : "Dismiss"}</Text>
                  </Pressable>
                </View>
              );
            })}
        </ScrollView>
      )}

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]} testID="cook-footer">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          accessibilityHint="Shows the step before"
          accessibilityState={{ disabled: step === 0 }}
          disabled={step === 0}
          onPress={() => go(step - 1)}
          style={({ pressed }) => [styles.move, styles.back, step === 0 && { opacity: 0.45 }, pressed_style(pressed)]}
        >
          <Text style={styles.moveText} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            Back
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? "Finish" : "Next"}
          accessibilityHint={last ? "Ends cooking and goes back to the recipe" : "Shows the next step"}
          onPress={() => (last ? done() : go(step + 1))}
          style={({ pressed }) => [styles.move, styles.next, pressed_style(pressed)]}
        >
          <Text style={[styles.moveText, { color: colors.accentText }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            {last ? "Finish" : "Next"}
          </Text>
        </Pressable>
      </View>

      {sheet === "ingredients" && (
        <KitchenSheet title="Ingredients" on_close={() => set_sheet(null)}>
          <Text style={type.muted}>{`Serves ${servings}`}</Text>
          {ingredients.map((ingredient, index) => {
            const label = format_ingredient({ ...ingredient, amount: scale_amount(ingredient.amount, factor) });
            const on = checked.includes(index);
            return (
              <Pressable
                key={index}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={label}
                onPress={() => change((old) => ({ checked: on ? old.checked.filter((i) => i !== index) : [...old.checked, index] }))}
                style={({ pressed }) => [styles.check, index > 0 && styles.divided, pressed_style(pressed)]}
              >
                <Ionicons name={on ? "checkbox" : "square-outline"} size={26} color={on ? colors.text : colors.muted} accessible={false} />
                <Text style={[type.body, { flex: 1 }, on && { textDecorationLine: "line-through", color: colors.muted }]}>{label}</Text>
              </Pressable>
            );
          })}
          {/* The same brand-dependent warning as the recipe screen and shared text (recipe.tsx, format.ts). */}
          <Text style={[type.muted, { marginTop: 12 }]}>{allergens}</Text>
          {!!may_contain && <Text style={type.muted}>{may_contain}</Text>}
        </KitchenSheet>
      )}
      {sheet === "timer" && (
        <KitchenSheet title="Set a timer" keyboard_height={keyboard_height} on_close={() => set_sheet(null)}>
          <View style={styles.minutes}>
            <TextInput
              accessibilityLabel="Timer minutes"
              autoFocus
              keyboardType="number-pad"
              value={minutes}
              onChangeText={set_minutes}
              maxLength={3}
              selectTextOnFocus
              style={styles.input}
            />
            <Text style={type.body}>minutes</Text>
          </View>
          <Button
            label="Start timer"
            disabled={!typed_ok}
            onPress={() => {
              set_sheet(null);
              start_timer(typed);
            }}
          />
          <Text style={[type.muted, { marginTop: 12 }]}>
            It keeps counting if you leave this screen, but the phone only buzzes while this screen is open.
          </Text>
        </KitchenSheet>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    top: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
    round: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
    name: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "700", textAlign: "center" },
    progress: { flexDirection: "row", gap: 4, paddingHorizontal: 20 },
    part: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.raised },
    count: { paddingHorizontal: 20, paddingTop: 12, fontWeight: "600" },
    page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
    step: { color: colors.text, fontSize: 28, lineHeight: 38 },
    label: { fontWeight: "600", marginTop: 24, marginBottom: 8 },
    card: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 16 },
    line: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, paddingVertical: 12 },
    divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    amount: { color: colors.text, fontSize: 18, lineHeight: 26, fontWeight: "700", minWidth: 76 },
    item: { color: colors.text, fontSize: 18, lineHeight: 26 },
    itemBox: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
    timer: {
      minHeight: 56,
      marginTop: 16,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: colors.muted,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    timerText: { color: colors.text, fontSize: 18, fontWeight: "600", flexShrink: 1 },
    link: { minHeight: 48, justifyContent: "center", alignItems: "center", marginTop: 8 },
    linkText: { fontWeight: "600", textDecorationLine: "underline" },
    running: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: 16,
      marginBottom: 8,
      paddingLeft: 16,
      borderRadius: 16,
      backgroundColor: colors.raised,
    },
    runningText: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, paddingVertical: 8 },
    clock: { color: colors.text, fontSize: 24, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
    stop: { minWidth: 72, minHeight: 52, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
    footer: {
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    move: { minHeight: 60, borderRadius: 30, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
    back: { flex: 1, backgroundColor: colors.raised },
    next: { flex: 2, backgroundColor: colors.accent },
    moveText: { color: colors.text, fontSize: 20, fontWeight: "700" },
    check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
    minutes: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
    input: {
      minWidth: 88,
      minHeight: 56,
      paddingHorizontal: 16,
      borderRadius: 14,
      backgroundColor: colors.surface,
      color: colors.text,
      fontSize: 24,
    },
  });
