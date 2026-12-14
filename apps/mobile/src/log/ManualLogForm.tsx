import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { useApp } from "../AppContext";
import { Button, Chip, Notice, useTheme } from "../ui/theme";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { pressed_style } from "../ui/pressed";
import { COLLECTION } from "../recipes/collectionPhotos";
import { opening_recipe } from "../recipes/cardLabel";
import { built_facts } from "../recipes/nutrition";
import { log_entry_for } from "./logEntry";
import { entry_extras, estimate_nutrient_parts, extras_summary, serving_extras, stored_extras } from "./extras";
import { useHealthSettings } from "../health/useHealth";
import { calorie_input, entry_calories } from "./calories";
import { entry_title } from "./logDisplay";
import { CompactLogTime, LogInput, LogTextAction } from "./LogControls";
import { LogSheet } from "./LogSheet";
import { amount_label, local_at, type LogEntry, type PortionLogStore } from "./portionLog";
import {
  estimate_extras,
  estimate_log_kind,
  guess_log_kind,
  portion_choices,
  scale_estimate,
  selected_portion,
  type CalorieEstimate,
  serving_words,
} from "./estimate";
import { fill_pending, request_calorie_estimate } from "./pendingEstimates";
import type { Kind } from "../recipes/types";
const styles_total = { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 } as const;
const COMMON = [
  "Water",
  "Black coffee",
  "Plain tea",
  "20 oz Gatorade",
  "2 eggs and toast",
  "A glass of orange juice",
  "A can of soda",
  "A beer",
  "A glass of wine",
];
export function ManualLogForm({
  log,
  on_saved,
  on_cancel,
  initial,
}: {
  log: PortionLogStore;
  /** A past entry to start from (a "Log again" chip held down): filled in with its calories and extras, to change. */
  initial?: LogEntry;
  on_saved: (entry: LogEntry) => void;
  on_cancel: () => void;
}) {
  const { api, user } = useApp();
  const { colors, type } = useTheme();
  const { values: onboarding_values, update: update_onboarding } = useOnboarding();
  const [privacy_open, set_privacy_open] = useState(!onboarding_values.estimate_privacy_seen);
  useEffect(() => {
    if (!onboarding_values.estimate_privacy_seen) update_onboarding({ estimate_privacy_seen: true });
  }, [onboarding_values.estimate_privacy_seen, update_onboarding]);
  const [kind, set_kind] = useState<Kind>("meal");
  const [name, set_name] = useState("");
  const [override, set_override] = useState("");
  const [editing, set_editing] = useState(false);
  const [at, set_at] = useState<string | null>(null);
  // "Show calories" off: the estimate still fills the log (totals stay right if it's turned back on), but no calories
  // are shown or asked for here; protein, fiber and fruit and veg show instead.
  const { show_calories } = useHealthSettings();
  const [estimate, set_estimate] = useState<{ key: string; answer: CalorieEstimate } | null>(null);
  const [multiplier, set_multiplier] = useState(1);
  const [recent, set_recent] = useState<LogEntry[]>([]);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState("");
  const [no_estimate, set_no_estimate] = useState(false);
  const saving = useRef(false);
  const request_revision = useRef(0);
  const [query_revision, set_query_revision] = useState(0);
  function invalidate_requests() {
    request_revision.current += 1;
    set_query_revision((value) => value + 1);
  }
  const mounted = useRef(true);
  const [chosen, set_chosen] = useState<LogEntry | { dish_id: string } | null>(null);
  const query_key = `${kind}|${name.trim()}`;
  const latest_key = useRef(query_key);
  useEffect(() => {
    latest_key.current = query_key;
  }, [query_key]);
  const in_flight = useRef<{ key: string; revision: number; promise: Promise<CalorieEstimate> } | null>(null);
  const answer = estimate?.key === query_key ? estimate.answer : null;
  const single = answer?.items.length === 1 ? answer.items[0] : null;
  const single_line = single ? serving_words(single, multiplier) : null;
  // Protein, carbs and fat, then the rest the estimate knows, for what was had: shown with every estimate, so the
  // macros never depend on typing calories. Unknown ones read "—" (not known), never zero.
  const nutrients = answer
    ? estimate_nutrient_parts(
        estimate_extras(answer, multiplier),
        answer.items.some((item) => item.kind === "drink" || (item.alcohol_g ?? 0) > 0),
      )
    : null;
  useEffect(() => {
    mounted.current = true;
    void log
      .list()
      .then(set_recent)
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, [log]);
  function request_estimate() {
    const revision = request_revision.current;
    if (in_flight.current?.key === query_key && in_flight.current.revision === revision) return in_flight.current.promise;
    const key = query_key;
    const promise = request_calorie_estimate(api, user?.uid ?? "", name, kind === "cocktail" ? "drink" : "food");
    in_flight.current = { key, revision, promise };
    void promise.then(
      (value) => {
        if (mounted.current && latest_key.current === key && request_revision.current === revision) {
          set_estimate({ key, answer: value });
          set_no_estimate(false);
        }
      },
      () => {
        if (mounted.current && latest_key.current === key && request_revision.current === revision)
          // Not an error: the entry still saves, and its nutrition fills in later (one quiet line, never red).
          set_no_estimate(true);
      },
    );
    return promise;
  }
  useEffect(() => {
    // Typed calories don't stop the estimate: they replace its calories, never its protein, carbs and fat.
    if (!name.trim() || chosen) return;
    const revision = request_revision.current;
    const timer = setTimeout(() => {
      if (request_revision.current !== revision) return;
      void request_estimate().catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- text and kind own the debounce; replies are key-guarded
  }, [query_key, chosen, query_revision]);
  const suggestions = useMemo(() => {
    const needle = name.trim().toLowerCase();
    if (!needle || chosen) return [];
    const seen = new Set<string>();
    return [
      ...recent
        .filter((entry) => entry_title(entry).toLowerCase().includes(needle))
        .map((entry) => ({ label: entry_title(entry), entry, dish: null })),
      ...COLLECTION.filter((dish) => dish.name.toLowerCase().includes(needle)).map((dish) => ({ label: dish.name, entry: null, dish })),
      ...COMMON.filter((label) => label.toLowerCase().includes(needle)).map((label) => ({ label, entry: null, dish: null })),
    ]
      .filter((item) => !seen.has(item.label.toLowerCase()) && Boolean(seen.add(item.label.toLowerCase())))
      .slice(0, 6);
  }, [name, recent, chosen]);
  function change_name(text: string) {
    invalidate_requests();
    set_chosen(null);
    set_name(text);
    set_kind(guess_log_kind(text));
    set_multiplier(1);
    set_problem("");
    set_no_estimate(false);
  }
  async function add() {
    if (saving.current || !name.trim()) return;
    const exact = calorie_input(override);
    if (exact === undefined) return set_problem("Enter a whole number of calories.");
    saving.current = true;
    set_busy(true);
    try {
      let entry: LogEntry;
      const selected = chosen;
      if (selected && "dish_id" in selected) {
        const dish = COLLECTION.find((item) => item.id === selected.dish_id)!;
        const opened = opening_recipe(dish, null)!;
        entry = await log.add({
          ...log_entry_for(dish.kind, opened.recipe, {
            diet: null,
            amount: multiplier,
            at: at ?? local_at(new Date()),
            bundled_id: dish.id,
          }),
          ...(exact !== null ? { calories: exact } : {}),
        });
      } else if (selected && !selected.manual) {
        const { id: _id, ...snapshot } = selected;
        entry = await log.add({
          ...snapshot,
          at: at ?? local_at(new Date()),
          amount: selected.amount * multiplier,
          ...(exact !== null
            ? { calories: exact }
            : selected.calories !== undefined
              ? { calories: Math.round(selected.calories * multiplier) }
              : {}),
        });
      } else {
        // No estimate yet: save now and fill in the nutrition when it arrives. Typed calories stay as typed; the fill
        // only adds protein, carbs, fat and the rest.
        const pending = !answer
          ? {
              text: name,
              kind: kind === "cocktail" ? ("drink" as const) : ("food" as const),
              multiplier,
              token: `${Date.now()}-${Math.random()}`,
              ...(exact !== null ? { keep_calories: true } : {}),
            }
          : undefined;
        entry = await log.add_manual({
          kind: answer ? estimate_log_kind(answer) : kind,
          name,
          at: at ?? local_at(new Date()),
          ...(answer ? { extras: estimate_extras(answer, multiplier) } : {}),
          ...(exact !== null
            ? { calories: exact }
            : answer
              ? { calories: scale_estimate(answer, multiplier), estimated: selected?.manual ? selected.estimated === true : true }
              : {}),
          ...(pending ? { pending } : {}),
        });
        if (entry.manual && entry.pending && user) void fill_pending(log, api, user.uid, entry);
      }
      on_saved(entry);
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't save your entry.");
      saving.current = false;
      set_busy(false);
    }
  }
  function choose(item: (typeof suggestions)[number]) {
    invalidate_requests();
    set_estimate(null);
    set_problem("");
    set_chosen(item.entry ?? (item.dish ? { dish_id: item.dish.id } : null));
    set_name(item.label);
    const next_kind = item.entry?.kind ?? item.dish?.kind ?? guess_log_kind(item.label);
    set_kind(next_kind);
    set_multiplier(1);
    const recipe = item.dish ? opening_recipe(item.dish, null)?.recipe : null;
    const calories = item.entry ? entry_calories(item.entry) : recipe ? built_facts(recipe)?.nutrition?.per_serving.calories : null;
    const quantity = item.entry && !item.entry.manual ? item.entry.amount : 1;
    const unit = item.entry?.manual ? "portion" : next_kind === "cocktail" ? "drink" : "serving";
    // Every stored extra comes along, like the calories: macros, fruit and veg, and a drink's alcohol grams, for the
    // whole past entry or a recipe serving. Leaving alcohol_g out sent a repeated beer's alcohol to "Other".
    const extras = item.entry ? entry_extras(item.entry) : recipe ? serving_extras(recipe, next_kind) : null;
    if (calories != null)
      set_estimate({
        key: `${next_kind}|${item.label}`,
        answer: {
          items: [
            {
              name: item.label,
              kind: next_kind === "cocktail" ? "drink" : "food",
              quantity,
              unit,
              grams_or_ml: 0,
              // Unrounded, like the saved entry (estimate_for_portion), so 2 servings of a 471.6-calorie recipe read
              // "About 943" here and in the Log, not 944 here and 943 there.
              calories,
              ...stored_extras(extras),
              confidence: "high",
            },
          ],
          total_calories: calories,
          understood_as: `${item.entry?.manual ? "1 portion" : amount_label(next_kind, quantity)} ${item.label}`,
        },
      });
  }
  // The pencil beside the total: "About 700 calories ✎" (the old separate "Edit calories" link).
  const edit_button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Edit calories"
      accessibilityHint="Type the calories yourself"
      accessibilityState={{ expanded: editing }}
      onPress={() => set_editing(true)}
      style={({ pressed }) => [{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }, pressed_style(pressed)]}
    >
      <Ionicons name="create-outline" size={20} color={colors.text} accessible={false} />
    </Pressable>
  );
  // Once, on opening: a held "Log again" chip fills the form in, the same way choosing a suggestion does.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initial) return;
    started.current = true;
    choose({ label: entry_title(initial), entry: initial, dish: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the entry the form opened with
  }, [initial]);
  return (
    <LogSheet
      title="Add food or drink"
      busy={busy}
      close={() => {
        if (!saving.current) on_cancel();
      }}
      footer={<Button label="Save entry" busy={busy} disabled={!name.trim()} onPress={() => void add()} />}
    >
      <LogInput
        label="What did you have?"
        label_action={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="About automatic estimates"
              accessibilityHint="Shows where your description is sent"
              onPress={() => {
                set_privacy_open(true);
                AccessibilityInfo.announceForAccessibility("About automatic estimates");
              }}
              style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={type.body}>ⓘ</Text>
            </Pressable>
            {/* Food or drink: chosen from the words on its own, and can still be changed here. */}
            <SegmentedTabs
              compact
              accessibility_label="Food or drink"
              items={[
                { key: "meal", label: "Food", accessibility_label: "Food" },
                { key: "cocktail", label: "Drink", accessibility_label: "Drink" },
              ]}
              selected_key={answer ? estimate_log_kind(answer) : kind}
              onSelect={(key) => {
                invalidate_requests();
                set_kind(key as Kind);
                set_chosen(null);
              }}
            />
          </View>
        }
        value={name}
        on_change={change_name}
        placeholder="e.g. 20 oz Gatorade, 2 eggs and toast, a glass of orange juice"
      />
      {privacy_open && (
        <View accessibilityLiveRegion="polite" style={{ marginVertical: 8 }}>
          <Text style={type.muted}>Automatic estimates send this description to the server and its AI provider.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss the estimate privacy note"
            onPress={() => set_privacy_open(false)}
            style={({ pressed }) => [
              { minHeight: 44, minWidth: 44, justifyContent: "center", alignSelf: "flex-start" },
              pressed_style(pressed),
            ]}
          >
            <Text style={[type.body, { fontWeight: "600", textDecorationLine: "underline" }]}>Got it</Text>
          </Pressable>
        </View>
      )}
      {suggestions.map((item) => (
        <LogTextAction key={item.label} label={item.label} on_press={() => choose(item)} />
      ))}
      <View accessibilityLiveRegion="polite" style={{ gap: 8, marginTop: 12 }}>
        {answer ? (
          <>
            {show_calories ? (
              <View style={styles_total}>
                <Text style={[type.heading, { flexShrink: 1, marginTop: 0, marginBottom: 0 }]}>
                  {single_line ? `${single_line} · ` : ""}
                  {override.trim()
                    ? `${override} calories · Your total`
                    : `About ${scale_estimate(answer, multiplier).toLocaleString()} calories`}
                </Text>
                {edit_button}
              </View>
            ) : (
              <Text style={type.heading}>
                {[single_line, extras_summary(estimate_extras(answer, multiplier))].filter(Boolean).join(" · ") || "Estimate ready"}
              </Text>
            )}
            {nutrients && (
              <View testID="estimate-nutrients" style={{ gap: 2 }}>
                <Text style={type.body} accessibilityLabel={nutrients.main_spoken}>
                  {nutrients.main}
                </Text>
                {!!nutrients.more && (
                  <Text style={type.muted} accessibilityLabel={nutrients.more_spoken}>
                    {nutrients.more}
                  </Text>
                )}
                <Text style={type.muted}>{nutrition_source(chosen, override.trim() !== "")}</Text>
              </View>
            )}
            {answer.items.length > 1 &&
              answer.items.map((item, index) => (
                <Text
                  key={index}
                  style={type.body}
                >{`${item.name}${show_calories ? ` · ${Math.round(item.calories * multiplier)} calories` : ""}`}</Text>
              ))}
            <Text style={type.label}>How much</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {/* The chosen portion shows as selected; the estimate's own amount is selected when it arrives. */}
              {portion_choices(answer).map((portion, index, choices) => (
                <Chip
                  key={portion.label}
                  label={portion.label}
                  selected={index === selected_portion(choices, multiplier)}
                  onPress={() => set_multiplier(portion.multiplier)}
                />
              ))}
            </View>
          </>
        ) : name.trim() ? (
          <View style={styles_total}>
            <Text
              style={[type.muted, { flexShrink: 1 }]}
              testID="estimate-pending"
              onPress={show_calories ? () => set_editing(true) : undefined}
              suppressHighlighting
            >
              {no_estimate
                ? show_calories
                  ? "No estimate right now. Save it and the nutrition fills in later, or type the calories."
                  : "No estimate right now. Save it and the details fill in later."
                : show_calories
                  ? "Calories pending"
                  : "Details pending"}
            </Text>
            {show_calories && edit_button}
          </View>
        ) : null}
        {!!problem && <Notice tone="error">{problem}</Notice>}
      </View>
      {/* Opens focused, on the number pad, so typing calories is one tap from the pencil or the pending line. */}
      {show_calories && editing && (
        <LogInput label="Calories for what you had" value={override} on_change={set_override} numeric auto_focus select_all />
      )}
      <CompactLogTime at={at} on_change={set_at} />
    </LogSheet>
  );
}

/** Where the preview's nutrition came from, in one short line. */
function nutrition_source(chosen: LogEntry | { dish_id: string } | null, typed_calories: boolean): string {
  if (chosen && "dish_id" in chosen) return "From Revel's recipe.";
  if (chosen && !chosen.manual) return "From the recipe you logged.";
  if (chosen) return "From your earlier entry.";
  return typed_calories ? "Estimated nutrition. Your calories replace the estimate's." : "Estimated nutrition. — means not known.";
}
