import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { format_minutes } from "../recipes/format";
import { explore_title, type ExploreResult } from "../recipes/exploreCatalog";
import { opening_recipe } from "../recipes/cardLabel";
import { RecipeCover } from "../ui/RecipeCover";
import { useTheme } from "../ui/theme";
import { card_badges, recipe_badges } from "../health/badges";
import { standard_drinks, standard_drinks_text } from "../health/drinks";
import { health_facts, known } from "../health/facts";
import { CardBadges, spoken_badges } from "../health/HealthBadges";
import { GRID_CARD_BADGE_LIMIT } from "../health/rules";
import { useHealthSettings } from "../health/useHealth";

/**
 * The card's facts after its kind and time: calories a serving when known and shown, and a drink's standard drinks
 * ("Drink · 3 min · 180 calories · 1.5 standard drinks").
 */
export function card_facts(entry: Pick<ExploreResult, "recipe" | "dish">, show_calories: boolean): string[] {
  const facts = health_facts(entry.recipe, entry.dish.kind);
  const calories = known(facts, "calories");
  const out = show_calories && calories !== null ? [`${Math.round(calories)} calories`] : [];
  if (entry.dish.kind === "cocktail") out.push(standard_drinks_text(standard_drinks(entry.recipe)));
  return out;
}

export function ExploreCard({
  entry,
  width,
  saved,
  busy,
  on_open,
  on_bookmark,
  badge_limit = GRID_CARD_BADGE_LIMIT,
  alcohol_free = false,
  pantry_coverage,
}: {
  entry: ExploreResult;
  /** One badge in a row, two in a grid (health/rules.ts). */
  badge_limit?: number;
  /** A drink in an alcohol-free row: the card shows, and opens, its alcohol-free version. */
  alcohol_free?: boolean;
  pantry_coverage?: string;
  width: number;
  saved: boolean;
  busy: boolean;
  on_open: () => void;
  on_bookmark: () => void;
}) {
  const { colors, type } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { dish, minutes, version, ingredient_match } = entry;
  // Only a version that worked out counts: otherwise the card shows the regular drink, named as itself.
  const opened = alcohol_free && dish.kind === "cocktail" ? opening_recipe(dish, null, true) : null;
  const free = opened?.diet === "non-alcoholic" ? opened : null;
  const shown = free ? { ...entry, recipe: free.recipe } : entry;
  const title = explore_title(free ? free.recipe.title : dish.name);
  const kind = dish.kind === "meal" ? "Meal" : "Drink";
  const time = minutes === null ? "Time unavailable" : minutes === 0 ? "Under 1 min" : format_minutes(minutes);
  const { goals, show_calories } = useHealthSettings();
  const badges = card_badges(recipe_badges(health_facts(shown.recipe, dish.kind), show_calories), goals, badge_limit);
  const facts = card_facts(shown, show_calories);
  return (
    <View testID={`explore-card-${dish.id}`} style={{ width, backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${kind}, ${time}${facts.map((f) => `, ${f}`).join("")}${spoken_badges(badges)}${free ? ", alcohol-free version" : version ? `, ${version} version` : ""}${ingredient_match ? ", matched by ingredient" : ""}${pantry_coverage ? `, ${pantry_coverage}` : ""}`}
        accessibilityHint="Opens the recipe"
        onPress={on_open}
        style={{ flex: 1 }}
      >
        <View style={{ height: width * 0.75, overflow: "hidden" }}>
          <RecipeCover id={dish.id} title={title} kind={dish.kind} source={dish.source} width={width} height={width * 0.75} />
        </View>
        <View style={{ padding: 12, gap: 8 }}>
          <Text numberOfLines={2} style={[type.body, { fontWeight: "600", lineHeight: 22, minHeight: 44 * fontScale }]}>
            {title}
          </Text>
          <Text style={type.muted}>{[`${kind} · ${time}`, ...facts].join(" · ")}</Text>
          {pantry_coverage && <Text style={type.body}>{pantry_coverage}</Text>}
          <View style={{ minHeight: 28 * fontScale, gap: 8 }}>
            <CardBadges badges={badges} />
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${title} from Saved` : `Save ${title}`}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={on_bookmark}
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          minWidth: 44,
          minHeight: 44,
          borderRadius: 22,
          backgroundColor: colors.surface,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={22} color={colors.accentInk} accessible={false} />
      </Pressable>
    </View>
  );
}
