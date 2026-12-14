// The meal planner (Premium): recipes on a day and a meal, moved or removed as plans change, and one shopping list
// for the week ahead that leaves out what the pantry already has.
import { OfflineBanner } from "../ui/OfflineBanner";
import { PlanDays } from "./PlanDays";
import { KitchenHeader, KitchenSheet } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import { RecipePreview } from "./RecipePreview";
import { ActionRow } from "../ui/ActionRow";
import { BALANCED_WEEK, BALANCED_WEEK_DONE } from "../health/copy";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { all_candidates, open_candidate } from "../planner/candidates";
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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dinner_candidates, recipe_key, salad_sides, week_candidate, week_so_far } from "./balancedWeek";
import { health_facts } from "../health/facts";
import { seeded_random } from "../health/pairing";
import { useHealthSettings } from "../health/useHealth";
import { main_protein, needs_side_salad, plan_balanced_week, side_for, swap_pick, week_summary, type WeekCandidate } from "../health/week";
import { IntroCard } from "../health/IntroCard";
import { ListPlaceholder } from "../ui/ListPlaceholder";

/** Set once someone taps "Don't suggest sides": the side-salad suggestion stays off on this phone. */
export const SIDE_SALAD_OFF_KEY = "relish.side-salad-off.v1";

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
  const [removed, set_removed] = useState<PlannedRecipe | null>(null);
  const expire_undo = useCallback(() => set_removed(null), [set_removed]);
  const [adding, set_adding] = useState<Meal | null>(null);
  const [moving, set_moving] = useState<PlannedRecipe | null>(null);
  const [replacing, set_replacing] = useState<PlannedRecipe | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [load_failed, set_load_failed] = useState(false);
  const { goals, diets } = useHealthSettings();
  // "Plan a balanced week": the preview of dinners for the empty days, before anything is added.
  const [preview, set_preview] = useState<{ day: string; pick: WeekCandidate<Candidate> }[] | null>(null);
  // Dinners just added by "Add to plan" or a side salad, for the undo bar.
  const [added, set_added] = useState<{ name: string; message: string; entries: PlannedRecipe[] } | null>(null);
  const expire_added = useCallback(() => set_added(null), [set_added]);
  const [sides_off, set_sides_off] = useState(true);
  // Each preview and swap draws differently (seeded at the tap, never during render).
  const runs = useRef(0);

  const reload = useCallback(async () => {
    void AsyncStorage.getItem(SIDE_SALAD_OFF_KEY).then(
      (value) => set_sides_off(value === "1"),
      () => set_sides_off(false),
    );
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
  const week_days = week_ahead(today);
  const week = new Set(week_days);
  const this_week = (entries ?? []).filter((e) => week.has(e.day));
  const dinners = this_week.filter((e) => e.meal === "dinner" && e.kind === "meal");
  const summary = week_summary(dinners.map((d) => ({ facts: health_facts(d.recipe, "meal"), protein: main_protein(d.recipe) })));
  const empty_days = week_days.filter((d) => !dinners.some((e) => e.day === d));
  const so_far = week_so_far(dinners);
  const pool = () => dinner_candidates(all_candidates(items), diets).map((c) => week_candidate(c, goals));
  const random = () => seeded_random(today.getTime() + (runs.current += 1));
  const open_preview = () => {
    set_problem(null);
    const picks = plan_balanced_week(empty_days, pool(), so_far, random());
    if (picks.length) set_preview(picks);
    else set_problem("Couldn't find dinners that fit your diet settings. Try adding some to Saved.");
  };
  const swap = (index: number) => {
    if (!preview) return;
    const next = swap_pick(
      preview.map((p) => p.pick),
      index,
      pool(),
      so_far,
      empty_days.length,
      random(),
    );
    if (next) set_preview(preview.map((p, i) => (i === index ? { ...p, pick: next } : p)));
    else set_note("No other dinner fits there right now.");
  };
  const add_preview = async () => {
    if (!preview || !plan) return;
    const picks = preview;
    set_preview(null);
    set_removed(null);
    try {
      const { entries: after, added: made } = await plan.add_to_days(
        picks.map((p) => ({ target: { day: p.day, meal: "dinner" }, item: p.pick.item })),
      );
      set_entries(after);
      if (made.length)
        set_added({
          name: "these dinners",
          message: `Added ${made.length} ${made.length === 1 ? "dinner" : "dinners"} to your plan`,
          entries: made,
        });
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add those dinners. Please try again.");
    }
  };
  const undo_added = async () => {
    if (added && plan && (await run(plan.remove_unchanged(added.entries)))) set_added(null);
  };
  // "Add a side salad?": one suggestion at a time, under the first dinner on the day shown with few vegetables.
  const side_dinner = sides_off
    ? null
    : ((entries ?? []).find(
        (e) =>
          e.day === day &&
          e.meal === "dinner" &&
          e.kind === "meal" &&
          needs_side_salad(health_facts(e.recipe, "meal")) &&
          !(entries ?? []).some((o) => o.day === day && o.meal === "dinner" && o.id !== e.id && /\b(?:salad|slaw)\b/i.test(o.recipe.title)),
      ) ?? null);
  const side = side_dinner ? side_for(recipe_key(side_dinner), dinner_candidates(salad_sides(), diets)) : null;
  const add_side = async () => {
    if (!side || !side_dinner || !plan) return;
    set_removed(null);
    try {
      const { entries: after, added: made } = await plan.add_many({ day: side_dinner.day, meal: "dinner" }, [side]);
      set_entries(after);
      if (made.length) set_added({ name: side.recipe.title, message: `Added ${side.recipe.title}`, entries: made });
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add the side. Please try again.");
    }
  };
  const sides_never = () => {
    set_sides_off(true);
    void AsyncStorage.setItem(SIDE_SALAD_OFF_KEY, "1").catch(() => {});
  };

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
      <View style={styles.screen}>
        <ListPlaceholder label="Loading your plan" />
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
          <OfflineBanner />
          <IntroCard screen="plan" />
          <PlanDays days={days} day={day} onSelect={set_day} counts={counts} today={today} />
          {!!summary && (
            <Text style={[type.muted, { marginTop: 8 }]} testID="week-summary">
              {summary}
            </Text>
          )}
          {/* "Plan a balanced week" lives here only. With every dinner of the next 7 days planned it stays, read as done
              and not tappable, so the place it was doesn't just go quiet. */}
          {!load_failed && (
            <View style={{ marginTop: 8 }} testID="balanced-week">
              {empty_days.length > 0 ? (
                <View style={styles.balancedSuggestion}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={BALANCED_WEEK}
                    accessibilityHint="Opens a dinner preview. Nothing is added until you tap Add to plan"
                    onPress={open_preview}
                    style={styles.balancedLink}
                  >
                    <Text style={[type.body, { flexShrink: 1, fontWeight: "600", textDecorationLine: "underline" }]}>{BALANCED_WEEK}</Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
                  </Pressable>
                  <Text
                    style={type.muted}
                  >{`Dinner ideas for ${empty_days.length} empty ${empty_days.length === 1 ? "day" : "days"}. You choose what to add.`}</Text>
                </View>
              ) : (
                <Text style={type.muted}>{BALANCED_WEEK_DONE}</Text>
              )}
            </View>
          )}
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
                {meal === "dinner" && side && side_dinner && (
                  <View style={styles.side} testID="side-salad">
                    <Text style={type.body}>{`Add a side salad? ${side.recipe.title} goes well with ${side_dinner.recipe.title}.`}</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${side.recipe.title} to dinner`}
                        onPress={() => void add_side()}
                        style={styles.sideButton}
                      >
                        <Text style={[type.body, styles.link]}>Add the salad</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Don't suggest sides"
                        accessibilityHint="Stops side salad suggestions on this phone"
                        onPress={sides_never}
                        style={styles.sideButton}
                      >
                        <Text style={type.muted}>{"Don't suggest sides"}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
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
            <Text style={[type.muted, { marginTop: 8 }]}>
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
      {preview && (
        <KitchenSheet
          title="A balanced week"
          on_close={() => set_preview(null)}
          footer={
            <Button
              label={`Add ${preview.length} ${preview.length === 1 ? "dinner" : "dinners"} to plan`}
              onPress={() => void add_preview()}
            />
          }
        >
          <Text style={type.muted}>
            {
              "Different dinners each night, no more than two on the same main protein, and a couple built around vegetables. Swap any you don't fancy."
            }
          </Text>
          {preview.length < empty_days.length && (
            <Text style={type.muted}>{"Not every empty day has a dinner that fits your diet settings, so some stay empty."}</Text>
          )}
          {preview.map((p, i) => (
            <View key={p.day} style={styles.previewRow} testID="balanced-pick">
              <View style={{ flex: 1, minWidth: 140 }}>
                <Text style={type.muted}>{day_label(p.day, today)}</Text>
                <Text style={type.body}>{p.pick.item.recipe.title}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Swap ${p.pick.item.recipe.title}, ${day_label(p.day, today)}`}
                accessibilityHint="Suggests a different dinner for this day"
                onPress={() => swap(i)}
                style={styles.sideButton}
              >
                <Text style={[type.body, styles.link]}>Swap</Text>
              </Pressable>
            </View>
          ))}
        </KitchenSheet>
      )}
      {removed && <UndoBar name={removed.recipe.title} on_undo={() => void undo()} on_expire={expire_undo} />}
      {added && !removed && (
        <UndoBar
          name={added.name}
          message={added.message}
          undo_label={`Undo adding ${added.name}`}
          on_undo={() => void undo_added()}
          on_expire={expire_added}
        />
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    balancedSuggestion: { gap: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingBottom: 12 },
    balancedLink: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, alignSelf: "flex-start", maxWidth: "100%" },
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    // Text buttons in the plan are neutral, underlined: coral is for the one primary button and selected states.
    link: { color: colors.text, fontWeight: "600", textDecorationLine: "underline" },
    days: { flexDirection: "row", flexWrap: "wrap", gap: 2, paddingBottom: 8 },
    meal: { marginTop: 16, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    mealHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
    round: { minWidth: 56, minHeight: 44, alignItems: "center", justifyContent: "center" },
    entry: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
      padding: 12,
      marginTop: 8,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    intro: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 8 },
    side: { marginTop: 8, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, gap: 4 },
    sideButton: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 4 },
    previewRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
  });
