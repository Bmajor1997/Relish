import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import { format_minutes } from "../recipes/format";
import { explore_title, type ExploreResult } from "../recipes/exploreCatalog";
import { opening_recipe } from "../recipes/cardLabel";
import { PhotoCard } from "../ui/PhotoCard";
import { useTheme } from "../ui/theme";
import { pressed_style } from "../ui/pressed";
import { card_badges, recipe_badges } from "../health/badges";
import { standard_drinks, standard_drinks_text } from "../health/drinks";
import { health_facts, known } from "../health/facts";
import { spoken_badges } from "../health/HealthBadges";
import { GRID_CARD_BADGE_LIMIT } from "../health/rules";
import { useHealthSettings } from "../health/useHealth";

/**
 * The card's facts after its kind and time: calories a serving when known and shown, and a drink's standard drinks
 * ("Drink · 3 min · 180 calories · 1.5 standard drinks").
 */
export function card_facts(entry: Pick<ExploreResult, "recipe" | "dish">, show_calories: boolean): string[] {
  const facts = health_facts(entry.recipe, entry.dish.kind);
  const calories = known(facts, "calories");
  const out = show_calories && calories !== null ? [`${Math.round(calories)} cal`] : [];
  return out;
}

/** The bookmark's visible circle; its touch area stays 44 points. */
export const BOOKMARK_SIZE = 32;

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
  const { colors } = useTheme();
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
  const drinks = dish.kind === "cocktail" ? standard_drinks(shown.recipe) : null;
  const drink_tag =
    drinks && !drinks.alcohol_free && drinks.value !== null
      ? standard_drinks_text(drinks).replace("standard drinks", "drinks").replace("standard drink", "drink")
      : null;
  const spoken = `${title}, ${kind}, ${time}${facts.map((f) => `, ${f.replace(/ cal$/, " calories")}`).join("")}${drinks ? `, ${standard_drinks_text(drinks)}` : ""}${spoken_badges(badges)}${free ? ", alcohol-free version" : version ? `, ${version} version` : ""}${ingredient_match ? ", matched by ingredient" : ""}${pantry_coverage ? `, ${pantry_coverage}` : ""}`;
  // The drinks and pantry tags join the detail line: "3 min · 1.5 drinks", "30 min · 2 of 4 ✓".
  const details = [
    ...facts,
    ...(drink_tag ? [drink_tag] : []),
    ...(pantry_coverage ? [`${pantry_coverage.replace(/^Have /i, "")} ✓`] : []),
  ];

  return (
    <PhotoCard
      testID={`explore-card-${dish.id}`}
      title={title}
      kind={dish.kind}
      minutes={minutes ?? 0}
      time={time}
      photoUri={null}
      photoSource={dish.source as number | null}
      cover_id={dish.id}
      width={width}
      height={card_height(width)}
      onPress={on_open}
      badges={badges}
      details={details}
      spoken={spoken}
      hint="Opens the recipe"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${title} from Saved` : `Save ${title}`}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={on_bookmark}
        testID="explore-bookmark"
        style={({ pressed }) => [
          // A 44-point touch area around a 32-point circle, 8 points in from the photo's corner.
          { position: "absolute", top: 2, right: 2, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
          pressed_style(pressed),
        ]}
      >
        <View
          testID="explore-bookmark-circle"
          style={{
            width: BOOKMARK_SIZE,
            height: BOOKMARK_SIZE,
            borderRadius: BOOKMARK_SIZE / 2,
            backgroundColor: colors.scrim,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={18} color={colors.text} accessible={false} />
        </View>
      </Pressable>
    </PhotoCard>
  );
}

/** Every recipe card is this tall for its width, so the cards in a row or a grid line up with no empty space. */
export const card_height = (width: number) => Math.round(width * 1.2);
