import { useRecipeOpenGuard } from "../recipes/useRecipeOpenGuard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import { day_key, type PlannedRecipe } from "../planner/mealPlan";
import { open_candidate } from "../planner/candidates";
import type { Candidate } from "../planner/pantryMatch";
import { dish_card_badges, opening_recipe } from "../recipes/cardLabel";
import { dish_by_id } from "../recipes/dishById";
import { recipe_minutes } from "../recipes/exploreCatalog";
import { format_minutes } from "../recipes/format";
import { local_day, type Pairing } from "../recipes/shelves";
import { curated_non_alcoholic } from "../recipes/curatedVersions";
import type { FromPantry } from "../health/pantryDrinks";
import { drink_for_night } from "../health/pairing";
import { tonights_drink, type SuggestedDrink } from "../health/tonight";
import { useHealthSettings } from "../health/useHealth";
import type { SavedRecipe } from "../recipes/types";
import { useOpeningDiet } from "../recipes/useOpenWallDish";
import { OwnRecipeCover } from "../saved/OwnRecipeCover";
import { saved_cover } from "../saved/savedCover";
import { CardBadges, spoken_badges } from "../health/HealthBadges";
import { ROW_CARD_BADGE_LIMIT } from "../health/rules";
import { pressed_style } from "../ui/pressed";
import { RecipeCover } from "../ui/RecipeCover";
import { UndoBar } from "../ui/UndoBar";
import { useTheme } from "../ui/theme";
import { planned_home_recipe } from "./homeCopy";

const drink_name = (drink: Pick<SuggestedDrink, "name" | "version">) =>
  drink.version === "alcohol-free" ? `alcohol-free ${drink.name}` : drink.name;
/** "Fish Tacos, with Mint Lemonade", "with a Margarita" or "with an alcohol-free Margarita". */
export function pairing_title(pairing: Pairing, drink: Pick<SuggestedDrink, "name" | "version">): string {
  const named = drink_name(drink);
  const article = drink.version === "everyday" ? "" : /^[aeiou]/i.test(named) ? "an " : "a ";
  return `${pairing.meal.name}, with ${article}${named}`;
}
const time_text = (minutes: number | null) =>
  minutes === null ? "Time unavailable" : minutes === 0 ? "Under 1 min" : format_minutes(minutes);

/** The existing daily pairing, or today's plan, without changing how suggestions are chosen. */
export function TonightCard({
  pairing,
  now,
  saved_items,
  on_plan_change,
}: {
  /** `pantry`: the pick comes from something in the person's pantry. */
  pairing: Pairing & { pantry?: FromPantry };
  now: Date;
  saved_items: SavedRecipe[];
  on_plan_change?: () => void;
}) {
  const { colors, type } = useTheme();
  const { width } = useWindowDimensions();
  const tile = Math.max(1, width - 40);
  const [cover_height, set_cover_height] = useState(tile * 0.75);
  const { plan, api, set_current, recipe_requests } = useApp();
  const { premium, require_premium } = usePremium();
  const opening_diet = useOpeningDiet();
  const { goals, show_calories } = useHealthSettings();
  const today = day_key(now);
  // "Make it alcohol-free", with the "Fewer drinks" goal, on a night that suggests a cocktail.
  const [chose_alcohol_free, set_chose_alcohol_free] = useState<string | null>(null);
  const [snapshot, set_snapshot] = useState<{ store: typeof plan; day: string; entries: PlannedRecipe[] } | null>(null);
  const [undo, set_undo] = useState<{ store: typeof plan; day: string; entries: PlannedRecipe[] } | null>(null);
  const [problem, set_problem] = useState("");
  const [busy, set_busy] = useState(false);
  const pending = useRef(false);
  const focused = useRef(false);
  const opening = useRef(0);
  const { claim, release } = useRecipeOpenGuard(recipe_requests);
  const current = useRef(plan);
  useEffect(() => {
    current.current = plan;
    return () => {
      current.current = null;
    };
  }, [plan]);
  const expire_undo = useCallback(() => set_undo(null), [set_undo]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      focused.current = true;
      if (premium && plan)
        void plan.list().then(
          (entries) => {
            if (live) set_snapshot({ store: plan, day: today, entries });
          },
          () => {
            if (live) set_problem("Couldn't check today's plan. Your suggestions are still available.");
          },
        );
      return () => {
        live = false;
        focused.current = false;
      };
    }, [plan, premium, today]),
  );
  const planned =
    premium !== false && snapshot && snapshot.store === plan && snapshot.day === today ? planned_home_recipe(snapshot.entries, now) : null;
  const night = local_day(now);
  const picked_alcohol_free = chose_alcohol_free === `${today}|${pairing.drink.id}`;
  const pour = pairing.pantry?.pour ?? null;
  const { suggestions, drink, alcohol_free_option } = useMemo(() => {
    const meal = opening_recipe(pairing.meal, opening_diet("meal"));
    const dinner: Candidate[] = meal ? [{ kind: pairing.meal.kind, recipe: meal.recipe, bundled_id: pairing.meal.id }] : [];
    // Juice from the pantry has no recipe to open or plan, only a name.
    if (pour)
      return {
        suggestions: dinner,
        drink: { id: null, name: pour, source: null, version: "everyday" as const },
        alcohol_free_option: false,
      };
    const cocktail = opening_recipe(pairing.drink, opening_diet("cocktail"))?.recipe ?? null;
    const tonight = tonights_drink(pairing, cocktail, picked_alcohol_free ? "alcohol-free" : drink_for_night(night, goals));
    const list: Candidate[] = [...dinner, { kind: "cocktail", recipe: tonight.recipe, bundled_id: tonight.id }];
    const option =
      goals.includes("fewer-drinks") && tonight.version === "cocktail" && !!cocktail && curated_non_alcoholic(cocktail) !== null;
    return { suggestions: list, drink: tonight, alcohol_free_option: option };
  }, [pairing, pour, opening_diet, goals, night, picked_alcohol_free]);
  const candidate = planned ?? suggestions[0];
  if (!candidate) return null;
  const kept = candidate.saved_id ? saved_items.find((item) => item.id === candidate.saved_id) : undefined;
  const cover = candidate.mine ? undefined : dish_by_id(candidate.bundled_id);
  const artwork = kept ? saved_cover(kept, (path) => api.image_uri(path)) : { source: cover?.source, uri: null };
  const artwork_height = Math.max(tile * 0.75, cover_height);
  const badges = planned ? [] : dish_card_badges(pairing.meal, opening_diet("meal"), goals, ROW_CARD_BADGE_LIMIT, { show_calories });
  const title = planned ? `Tonight: ${candidate.recipe.title}` : pairing_title(pairing, drink);
  const pantry_line = !planned && pairing.pantry ? `In your pantry: ${pairing.pantry.item}` : null;
  const minutes = recipe_minutes(candidate.recipe);
  // Someone's own recipe may leave its times blank; the card then gives no time.
  const time = candidate.mine && minutes === 0 ? "" : ` · ${time_text(minutes)}`;
  const metadata = `${candidate.kind === "meal" ? "Meal" : "Drink"}${time}${!planned && suggestions[1] ? ` · Drink · ${time_text(recipe_minutes(suggestions[1].recipe))}` : ""}`;
  const open = async (entry: Candidate, cooking = false) => {
    if (!claim()) return;
    const request = ++opening.current;
    const is_current = () => focused.current && current.current === plan && opening.current === request;
    try {
      await open_candidate(entry, saved_items, set_current, cooking ? "/cook" : "/recipe", is_current);
    } catch {
      release();
      if (is_current()) set_problem("Couldn't open that recipe. Try again.");
    }
  };
  const add = async () => {
    if (pending.current) return;
    pending.current = true;
    set_busy(true);
    set_problem("");
    set_undo(null);
    const store = plan;
    try {
      if (!(await require_premium("planner"))) return;
      if (!store || !focused.current || current.current !== store) return;
      const { entries: after, added } = await store.add_many({ day: today, meal: "dinner" }, suggestions);
      if (current.current !== store) return;
      set_snapshot({ store, day: today, entries: after });
      on_plan_change?.();
      if (added.length) set_undo({ store, day: today, entries: added });
      else set_problem("Already in tonight's dinner.");
    } catch (cause) {
      if (current.current === store) set_problem(cause instanceof Error ? cause.message : "Couldn't add to your plan. Try again.");
    } finally {
      pending.current = false;
      set_busy(false);
    }
  };
  const undo_add = async () => {
    if (!undo || undo.day !== today || !plan || undo.store !== plan || pending.current) return;
    pending.current = true;
    try {
      const entries = await plan.remove_unchanged(undo.entries);
      if (current.current !== plan) return;
      set_snapshot({ store: plan, day: today, entries });
      on_plan_change?.();
      set_undo(null);
    } catch {
      if (current.current === plan) set_problem("Couldn't undo that addition. Try Undo again.");
    } finally {
      pending.current = false;
    }
  };
  return (
    <View style={{ marginTop: 20, paddingHorizontal: 20 }}>
      <Text style={[type.heading, { marginTop: 0, marginBottom: 12 }]} accessibilityRole="header">
        {"Tonight's pick"}
      </Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden" }}>
        <View style={{ overflow: "hidden" }} onLayout={(event) => set_cover_height(event.nativeEvent.layout.height)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${planned ? title : `Tonight's pick: ${title}`}. ${candidate.kind === "meal" ? "Meal" : "Drink"}, ${minutes === null ? "time unavailable" : `${minutes} minutes`}${pantry_line ? `. ${pantry_line}` : ""}${spoken_badges(badges)}.`}
            accessibilityHint="Opens the recipe"
            onPress={() => void open(candidate)}
            style={({ pressed }) => [
              { minHeight: tile * 0.75, paddingTop: tile * 0.38, justifyContent: "flex-end" },
              pressed_style(pressed),
            ]}
          >
            <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}>
              <RecipeCover
                key={`${candidate.saved_id ?? candidate.bundled_id ?? candidate.recipe.title}|${artwork.uri ?? artwork.source ?? ""}|${tile}`}
                id={candidate.saved_id ?? candidate.bundled_id ?? candidate.recipe.title}
                title={candidate.recipe.title}
                kind={candidate.kind}
                source={artwork.source}
                uri={artwork.uri}
                width={tile}
                height={artwork_height}
                fade_in
                fallback={
                  candidate.mine ? <OwnRecipeCover title={candidate.recipe.title} width={tile} height={artwork_height} /> : undefined
                }
              />
            </View>
            <View style={{ padding: 16, backgroundColor: colors.photoShade }}>
              <LinearGradient
                pointerEvents="none"
                colors={[colors.transparent, colors.photoShade]}
                style={{ position: "absolute", top: -40, height: 40, left: 0, right: 0 }}
              />
              <Text style={[type.title, { color: colors.photoText }]}>{title}</Text>
              <Text style={[type.muted, { color: colors.photoText, opacity: 0.86, marginTop: 8 }]}>{metadata}</Text>
              {pantry_line && <Text style={[type.muted, { color: colors.photoText, marginTop: 4 }]}>{pantry_line}</Text>}
            </View>
          </Pressable>
          {!planned && suggestions[1] && drink.id && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${drink_name(drink)} recipe, Drink`}
              onPress={() => void open(suggestions[1])}
              style={({ pressed }) => [
                {
                  position: "absolute",
                  top: 12,
                  right: 12,
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: colors.photoText,
                },
                pressed_style(pressed),
              ]}
            >
              <RecipeCover
                key={drink.id}
                id={drink.id}
                title={drink.name}
                kind="cocktail"
                source={drink.source}
                width={56}
                height={56}
                fade_in
              />
            </Pressable>
          )}
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <CardBadges badges={badges} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={planned ? `Open ${candidate.recipe.title} recipe` : `Cook ${pairing.meal.name} tonight`}
              onPress={() => void open(candidate, !planned)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={[type.body, { fontWeight: "600", textDecorationLine: "underline" }]}>
                {planned ? "Open recipe" : "Cook tonight"}
              </Text>
            </Pressable>
            {!planned && alcohol_free_option && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Make the ${pairing.drink.name} alcohol-free`}
                accessibilityHint="Suggests its alcohol-free version tonight"
                onPress={() => set_chose_alcohol_free(`${today}|${pairing.drink.id}`)}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={[type.body, { fontWeight: "600", textDecorationLine: "underline" }]}>Make it alcohol-free</Text>
              </Pressable>
            )}
            {!planned && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Add ${pairing.meal.name} to tonight's plan`}
                accessibilityHint={pour ? undefined : `Also adds ${drink_name(drink)} to today's dinner`}
                disabled={busy}
                accessibilityState={{ disabled: busy, busy }}
                onPress={() => void add()}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={[type.body, { color: colors.text, fontWeight: "600" }]}>{busy ? "Adding…" : "Add to plan"}</Text>
              </Pressable>
            )}
          </View>
          {planned && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Or try: ${pairing_title(pairing, drink)}`}
              onPress={() => void open(suggestions[0])}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={type.muted}>{`Or try: ${pairing_title(pairing, drink)}`}</Text>
            </Pressable>
          )}
        </View>
      </View>
      {!!problem && (
        <Text style={type.muted} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      {undo && undo.day === today && undo.store === plan && !!undo.entries.length && (
        <UndoBar
          name="tonight's dinner"
          message="Added to tonight's dinner"
          undo_label="Undo adding tonight's dinner"
          on_undo={() => void undo_add()}
          on_expire={expire_undo}
        />
      )}
    </View>
  );
}
