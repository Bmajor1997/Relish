// The meal planner (Premium): recipes on a day and a meal, moved or removed as plans change, and one shopping list
// for the week ahead that leaves out what the pantry already has.
import { KitchenHeader } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import { RecipePreview } from "./RecipePreview";
import { ActionRow } from "../ui/ActionRow";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { open_candidate } from "../planner/candidates";
import {
  day_in_sentence,
  day_label,
  MEAL_LABELS,
  MEALS,
  type Meal,
  type PlannedRecipe,
  type PlanTarget,
  plan_days,
  week_ahead,
} from "../planner/mealPlan";
import type { Candidate } from "../planner/pantryMatch";
import { PlanSheet } from "../planner/PlanSheet";
import { add_planned_to_list } from "../planner/planToList";
import { RecipePicker } from "../planner/RecipePicker";
import { ShoppingListFullError } from "../planner/shoppingList";
import type { SavedRecipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

/** `on_list_ready`: in the Kitchen tab, show the List section (with this note) instead of opening its own screen. */
export function PlanView({ on_list_ready }: { on_list_ready?: (note: string) => void } = {}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { plan, saved, shopping, pantry, set_current } = useApp();
  const [entries, set_entries] = useState<PlannedRecipe[] | null>(null);
  const [items, set_items] = useState<SavedRecipe[]>([]);
  const today = new Date();
  // Every day a recipe can be planned for, so nothing planned is ever out of reach.
  const days = plan_days(today);
  const [day, set_day] = useState(days[0]);
  const [week_offset, set_week_offset] = useState(0);
  const [removed, set_removed] = useState<PlannedRecipe | null>(null);
  const expire_undo = useCallback(() => set_removed(null), []);
  const [adding, set_adding] = useState<Meal | null>(null);
  const [moving, set_moving] = useState<PlannedRecipe | null>(null);
  const [replacing, set_replacing] = useState<PlannedRecipe | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [load_failed, set_load_failed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [p, list] = await Promise.all([plan?.list() ?? [], saved.list()]);
      set_entries(p);
      set_items(list);
      set_load_failed(false);
    } catch {
      set_entries((shown) => shown ?? []);
      set_load_failed(true);
    }
  }, [plan, saved]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const run = async (change: Promise<PlannedRecipe[]> | undefined) => {
    set_problem(null);
    set_note(null);
    try {
      if (change) set_entries(await change);
      return true;
    } catch (error) {
      set_problem((error as Error).message || "Couldn't change the plan. Please try again.");
      return false;
    }
  };
  async function add(meal: Meal, c: Candidate) {
    set_adding(null);
    const target = replacing;
    set_replacing(null);
    if (target) await run(plan?.replace(target.id, c));
    else await run(plan?.add({ day, meal }, c));
  }
  async function move(entry: PlannedRecipe, target: PlanTarget) {
    if (await run(plan?.move(entry.id, target))) set_moving(null);
  }

  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of entries ?? []) n.set(e.day, (n.get(e.day) ?? 0) + 1);
    return n;
  }, [entries]);
  const week = new Set(week_ahead(today));
  const this_week = (entries ?? []).filter((e) => week.has(e.day));

  // Set at once (state waits for the next render), so a quick second tap can't start a second add.
  const making_list = useRef(false);
  async function make_list() {
    if (!this_week.length || !shopping || making_list.current) return;
    making_list.current = true;
    set_busy(true);
    set_problem(null);
    try {
      // Each planned meal goes on the list once; only what the pantry certainly has is left out.
      const message = await add_planned_to_list(shopping, (await pantry?.list()) ?? [], this_week);
      if (on_list_ready) on_list_ready(message);
      else router.push({ pathname: "/shopping", params: { note: message } });
    } catch (error) {
      set_problem(error instanceof ShoppingListFullError ? error.message : "Couldn't make the shopping list. Please try again.");
    } finally {
      making_list.current = false;
      set_busy(false);
    }
  }

  if (!entries)
    return (
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading your plan" />
      </View>
    );
  async function remove(entry: PlannedRecipe) {
    if (await run(plan?.remove(entry.id))) set_removed(entry);
  }
  async function undo() {
    if (removed && (await run(plan?.restore(removed)))) set_removed(null);
  }
  const on_day = entries.filter((e) => e.day === day);
  return (
    // "handled" lets a tap on Plan's own buttons through while a keyboard is up. The recipe picker is a separate
    // pop-up (a Modal) and sets this on its own result list (RecipePicker.tsx); this setting doesn't reach it.
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingVertical: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.pad}>
          <KitchenHeader
            count={`${this_week.length} ${this_week.length === 1 ? "meal" : "meals"} this week`}
            help="Pick a day and add a recipe beside any meal. Move a recipe to change its day or slot. Add ingredients to your list once the week is planned."
          />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous week"
              disabled={week_offset === 0}
              accessibilityState={{ disabled: week_offset === 0 }}
              onPress={() => {
                const offset = Math.max(0, week_offset - 7);
                set_week_offset(offset);
                set_day(days[offset]);
              }}
              style={styles.iconButton}
            >
              <Ionicons name="chevron-back" size={20} color={week_offset ? colors.accentInk : colors.muted} />
            </Pressable>
            <Text style={type.muted}>Week ahead</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next week"
              disabled={week_offset + 7 >= days.length}
              accessibilityState={{ disabled: week_offset + 7 >= days.length }}
              onPress={() => {
                const offset = week_offset + 7;
                set_week_offset(offset);
                set_day(days[offset]);
              }}
              style={styles.iconButton}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.accentInk} />
            </Pressable>
          </View>
          <View style={styles.days} accessibilityRole="tablist" accessibilityLabel="Day">
            {days.slice(week_offset, week_offset + 7).map((d) => {
              const date = new Date(`${d}T12:00:00`);
              const count = counts.get(d) ?? 0;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: d === day }}
                  accessibilityLabel={`${day_label(d, today)}${count ? `, ${count} planned ${count === 1 ? "meal" : "meals"}` : ", nothing planned"}`}
                  onPress={() => set_day(d)}
                  style={{
                    flex: 1,
                    minWidth: 44,
                    minHeight: 64,
                    paddingVertical: 8,
                    borderRadius: 16,
                    alignItems: "center",
                    backgroundColor: d === day ? colors.accentTint : colors.surface,
                  }}
                >
                  <Text style={[type.muted, { fontSize: 11 }]}>{date.toLocaleDateString("en-US", { weekday: "short" })}</Text>
                  <Text style={[type.body, { fontWeight: "700" }]}>{date.getDate()}</Text>
                  <View
                    testID={`plan-dot-${d}`}
                    accessibilityElementsHidden
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 3,
                      marginTop: 4,
                      backgroundColor: count ? colors.accentInk : "transparent",
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.pad}>
          {load_failed && (
            <View>
              <Notice tone="error">{"Couldn't load your plan. Nothing planned has been removed."}</Notice>
              <Button label="Try again" variant="secondary" onPress={() => void reload()} />
            </View>
          )}
          {!entries.length && !load_failed && (
            <View style={styles.intro}>
              <Text style={[type.heading, { marginTop: 0 }]} accessibilityRole="header">
                Plan your week
              </Text>
              <Text style={type.muted}>
                Pick a day, then tap + beside a meal to add a saved recipe or one from Relish. When the week is planned, make one shopping
                list for it.
              </Text>
              <ActionRow icon="add" title={`Add a dinner for ${day_in_sentence(day, today)}`} onPress={() => set_adding("dinner")} />
            </View>
          )}
          {problem && <Notice tone="error">{problem}</Notice>}
          {note && <Notice>{note}</Notice>}
          {MEALS.map((meal) => {
            const planned = on_day.filter((e) => e.meal === meal);
            return (
              <View key={meal} style={styles.meal}>
                <View style={styles.mealHeader}>
                  <Text style={[type.heading, { marginTop: 0, marginBottom: 0 }]} accessibilityRole="header">
                    {MEAL_LABELS[meal]}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Add a recipe to ${MEAL_LABELS[meal]}, ${day_label(day, today)}`}
                    hitSlop={8}
                    onPress={() => set_adding(meal)}
                    style={styles.round}
                  >
                    <Text style={type.muted}>+ Add</Text>
                  </Pressable>
                </View>
                {planned.map((entry) => (
                  <View key={entry.id} style={styles.entry}>
                    <RecipePreview candidate={entry} saved={items} width={64} height={64} />
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${entry.recipe.title}`}
                        onPress={() => void open_candidate(entry, items, set_current)}
                        style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={type.body}>{entry.recipe.title}</Text>
                        {!!entry.servings && <Text style={type.muted}>{`For ${entry.servings}`}</Text>}
                      </Pressable>
                      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Swap ${entry.recipe.title}`}
                          accessibilityHint="Choose a different recipe for this meal"
                          onPress={() => {
                            set_replacing(entry);
                            set_adding(entry.meal);
                          }}
                          style={styles.iconButton}
                        >
                          <Ionicons name="refresh-outline" size={20} color={colors.muted} accessible={false} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${entry.recipe.title}`}
                          onPress={() => set_moving(entry)}
                          style={styles.iconButton}
                        >
                          <Ionicons name="swap-horizontal" size={20} color={colors.muted} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${entry.recipe.title} from ${MEAL_LABELS[meal]}`}
                          onPress={() => void remove(entry)}
                          style={styles.iconButton}
                        >
                          <Ionicons name="close" size={20} color={colors.muted} />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
          {!on_day.length && (
            <Text style={[type.muted, { marginTop: 8 }]}>
              Nothing planned for {day_in_sentence(day, today)} yet. Tap + to add a recipe.
            </Text>
          )}
          <Button
            label="Add ingredients to shopping list"
            disabled={!this_week.length}
            busy={busy}
            hint="Adds to your current shopping list. Meals already on it aren't added again, and nothing on it is removed"
            onPress={() => void make_list()}
          />
          {!!this_week.length && (
            <Text style={[type.muted, { marginTop: 6 }]}>
              {`${this_week.length} planned ${this_week.length === 1 ? "recipe" : "recipes"} in the next 7 days. Ingredients already in your Pantry are skipped.`}
            </Text>
          )}
        </View>
        {adding && (
          <RecipePicker
            title={`Add to ${MEAL_LABELS[adding]}, ${day_label(day, today)}`}
            items={items}
            on_pick={(c) => void add(adding, c)}
            on_close={() => {
              set_adding(null);
              set_replacing(null);
            }}
          />
        )}
        {moving && (
          <PlanSheet
            title={moving.recipe.title}
            action="Move"
            initial={{ day: moving.day, meal: moving.meal }}
            problem={problem}
            on_choose={(target) => void move(moving, target)}
            on_close={() => {
              set_moving(null);
              set_problem(null);
            }}
          />
        )}
      </ScrollView>
      {removed && <UndoBar name={removed.recipe.title} on_undo={() => void undo()} on_expire={expire_undo} />}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    days: { flexDirection: "row", flexWrap: "wrap", gap: 2, paddingBottom: 6 },
    meal: { marginTop: 16, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    mealHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
    round: { minWidth: 56, minHeight: 44, alignItems: "center", justifyContent: "center" },
    entry: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
      padding: 10,
      marginTop: 6,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    intro: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface },
  });
