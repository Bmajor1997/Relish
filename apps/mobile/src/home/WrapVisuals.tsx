import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import type { SundayWrap } from "../log/sundayWrap";
import { dish_by_id } from "../recipes/dishById";
import { fonts } from "../ui/theme";
import { ForkKnifeIcon, FruitIcon, HIGHLIGHT_DARK, TintedIcon, VegetableIcon, WaterGlassIcon } from "../ui/icons";
import { RecipeCover } from "../ui/RecipeCover";

export const WRAP_INK = "#FFF8ED";
export const WRAP_SOFT = "#FFFFFF45";
const MACRO_COLORS = ["#FFAD98", "#F8CD7C", "#BFE5B9"];
const MACRO_NAMES = ["Protein", "Carbs", "Fat"];
const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

export function date_from_key(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const weekday = (day: string) => date_from_key(day).toLocaleDateString(undefined, { weekday: "long" });
export function wrap_range(wrap: SundayWrap) {
  const first = date_from_key(wrap.days[0].date);
  const last = date_from_key(wrap.days[6].date);
  const month_day = (day: Date) => day.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return first.getMonth() === last.getMonth() ? `${month_day(first)}–${last.getDate()}` : `${month_day(first)}–${month_day(last)}`;
}

export function WeekDots({ days, reduced }: { days: SundayWrap["days"]; reduced: boolean }) {
  return (
    <View
      style={styles.dots}
      accessible
      accessibilityLabel={days.map((day) => `${weekday(day.date)}, ${day.count ? "logged" : "nothing logged"}`).join("; ")}
    >
      {days.map((day, index) => (
        <View key={day.date} style={styles.dotItem}>
          <View style={styles.dot}>
            {!!day.count && (
              <Animated.View entering={reduced ? undefined : FadeIn.delay(index * 90).duration(160)} style={styles.dotFill} />
            )}
          </View>
          <Text style={styles.small}>{LETTERS[date_from_key(day.date).getDay()]}</Text>
        </View>
      ))}
    </View>
  );
}

export function CalorieChart({ wrap, progress }: { wrap: SundayWrap; progress: number }) {
  const max = Math.max(1, ...wrap.days.map((day) => day.calories ?? 0));
  return (
    <View style={styles.chartArea}>
      <View style={styles.chart}>
        {wrap.days.map((day) => (
          <View
            key={day.date}
            style={styles.column}
            accessible
            accessibilityLabel={`${weekday(day.date)}, ${!day.count ? "nothing logged" : day.calories === null ? "calories unknown" : `${day.partial ? "at least " : day.estimated ? "about " : ""}${day.calories.toLocaleString()} calories`}`}
          >
            <Text style={styles.barLabel} adjustsFontSizeToFit numberOfLines={1}>
              {day.calories === null ? "—" : day.calories.toLocaleString()}
            </Text>
            {day.calories !== null && (
              <View style={[styles.bar, { height: Math.max(2, (day.calories / max) * 96 * progress), opacity: day.partial ? 0.55 : 1 }]} />
            )}
          </View>
        ))}
      </View>
      <View style={styles.dayLabels} accessible={false}>
        {wrap.days.map((day) => (
          <Text key={day.date} style={[styles.small, styles.dayLabel]}>
            {LETTERS[date_from_key(day.date).getDay()]}
          </Text>
        ))}
      </View>
      {wrap.goal !== null && <Text style={styles.small}>{`Goal ${wrap.goal.toLocaleString()} cal a day`}</Text>}
      {wrap.days.some((day) => day.partial) && <Text style={styles.small}>Lighter bars show partial totals.</Text>}
    </View>
  );
}

export function PlateDonut({ macros, progress }: { macros: SundayWrap["macros"]; progress: number }) {
  const weights = macros.map(({ grams }, i) => (grams ?? 0) * (i === 2 ? 9 : 4));
  const sum = weights.reduce((a, b) => a + b, 0);
  const perimeter = 2 * Math.PI * 71;
  return (
    <View style={styles.macro}>
      <Svg width={184} height={184} viewBox="0 0 184 184" accessible={false}>
        <Circle cx={92} cy={92} r={71} fill="none" stroke={WRAP_SOFT} strokeWidth={24} />
        {weights.map(
          (weight, index) =>
            weight > 0 && (
              <Circle
                key={MACRO_NAMES[index]}
                cx={92}
                cy={92}
                r={71}
                fill="none"
                stroke={MACRO_COLORS[index]}
                strokeWidth={24}
                rotation={-90}
                origin="92, 92"
                strokeDasharray={[(perimeter * weight * progress) / sum, perimeter]}
                strokeDashoffset={(-perimeter * weights.slice(0, index).reduce((a, b) => a + b, 0)) / sum}
              />
            ),
        )}
      </Svg>
      <View style={styles.macroLegend}>
        {macros.map(({ key, grams, partial }, index) => (
          <View key={key} style={styles.macroItem}>
            <View style={[styles.legendDot, { backgroundColor: MACRO_COLORS[index] }]} />
            <Text style={styles.small}>
              {`${MACRO_NAMES[index]} · ${grams === null ? "unknown" : `${partial ? "≥ " : ""}${Math.round(grams).toLocaleString()} g`}`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The Wrap page's side padding (SundayWrapButton's content), so two tiles and their gap fill the page exactly. */
export const WRAP_PAGE_PADDING = 20;
export const GALLERY_GAP = 12;
export const GALLERY_MAX = 6;
const TILE_PAD = 8;
const PHOTO_HEIGHT = 72;
const TITLE_LINE = 20;
// Words that make a typed entry a drink, so it gets the glass in place of the fork and knife.
const DRINK_WORDS =
  /\b(water|juice|coffee|tea|latte|espresso|cappuccino|milk|smoothie|shake|soda|cola|lemonade|beer|wine|cider|cocktail|spritz|martini|margarita|negroni|kombucha|drink|glass|cup|mug)s?\b/i;

export const capitalize_first = (text: string) => text.trim().replace(/^\S/, (first) => first.toUpperCase());
export const is_drink_name = (text: string) => DRINK_WORDS.test(text);

type GalleryItem =
  | { kind: "recipe"; key: string; title: string; recipe: SundayWrap["recipes"][number] }
  | { kind: "typed"; key: string; title: string; drink: boolean }
  | { kind: "more"; key: string; title: string; count: number };

/** Recipes first, then typed foods (first letter capitalized), at most six tiles: past six, the sixth is "+N more". */
export function gallery_items(recipes: SundayWrap["recipes"], foods: SundayWrap["text_foods"]): GalleryItem[] {
  const all: GalleryItem[] = [
    ...recipes.map((recipe, index) => ({ kind: "recipe" as const, key: `recipe:${index}:${recipe.title}`, title: recipe.title, recipe })),
    ...foods.map((food, index) => ({
      kind: "typed" as const,
      key: `typed:${index}:${food}`,
      title: capitalize_first(food),
      drink: is_drink_name(food),
    })),
  ];
  if (all.length <= GALLERY_MAX) return all;
  const count = all.length - (GALLERY_MAX - 1);
  return [...all.slice(0, GALLERY_MAX - 1), { kind: "more", key: "more", title: `+${count} more`, count }];
}

/**
 * "What you had this week": a two-column grid of equal tiles, each half the page width less the gap and the same
 * height. A Relish recipe shows its photo with the title under it; a typed entry shows a small fork and knife (or a
 * glass for a drink) in the same spot, so every row lines up. Names wrap to two lines at most; each tile reads the
 * full name.
 */
export function RecipeGallery({ recipes, foods }: { recipes: SundayWrap["recipes"]; foods: SundayWrap["text_foods"] }) {
  const { width, fontScale } = useWindowDimensions();
  if (!recipes.length && !foods.length) return null;
  const tile_width = Math.floor((width - WRAP_PAGE_PADDING * 2 - GALLERY_GAP) / 2);
  const inner_width = tile_width - TILE_PAD * 2;
  // Two lines of the title at the reader's text size, so larger text still fits and every tile stays the same height.
  const title_height = Math.ceil(TITLE_LINE * 2 * Math.max(1, fontScale || 1));
  const tile = { width: tile_width, height: TILE_PAD * 2 + PHOTO_HEIGHT + TILE_PAD + title_height };
  return (
    <View style={styles.gallery} testID="wrap-gallery">
      {gallery_items(recipes, foods).map((item) => (
        <View
          key={item.key}
          testID="wrap-gallery-tile"
          style={[styles.galleryTile, tile]}
          accessible
          accessibilityLabel={item.kind === "more" ? `${item.count} more` : item.title}
        >
          {item.kind === "recipe" ? (
            <RecipeCover
              id={item.recipe.id ?? item.recipe.title}
              kind={item.recipe.kind}
              title={item.recipe.title}
              width={inner_width}
              height={PHOTO_HEIGHT}
              source={dish_by_id(item.recipe.id)?.source}
            />
          ) : (
            <View style={[styles.galleryMark, { width: inner_width }]}>
              {item.kind === "typed" && (
                <TintedIcon
                  icon={item.drink ? WaterGlassIcon : ForkKnifeIcon}
                  color={WRAP_INK}
                  testID={item.drink ? "mark-drink" : "mark-food"}
                />
              )}
              {item.kind === "more" && <Text style={styles.moreCount}>{`+${item.count}`}</Text>}
            </View>
          )}
          <Text style={[styles.small, { maxHeight: title_height }]} numberOfLines={2} ellipsizeMode="tail">
            {item.title}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function HighlightTiles({ wrap, progress }: { wrap: SundayWrap; progress: number }) {
  const tiles = [
    { label: "Water", icon: WaterGlassIcon, color: HIGHLIGHT_DARK.water, value: wrap.water_fl_oz || null, unit: "fl oz", partial: false },
    { label: "Fruit", icon: FruitIcon, color: HIGHLIGHT_DARK.fruit, value: wrap.fruit, unit: "servings", partial: wrap.fruit_partial },
    {
      label: "Vegetables",
      icon: VegetableIcon,
      color: HIGHLIGHT_DARK.vegetables,
      value: wrap.veg,
      unit: "servings",
      partial: wrap.veg_partial,
    },
  ] as const;
  return (
    <View style={styles.tiles}>
      {tiles.map(({ label, icon, color, value, unit, partial }) => (
        <View
          key={label}
          style={styles.tile}
          accessible
          accessibilityLabel={
            value === null
              ? `${label}, unknown`
              : `${label}, ${partial ? "at least " : ""}${(Math.round(value * 10) / 10).toLocaleString()} ${unit}`
          }
        >
          <TintedIcon icon={icon} color={color} testID={`highlight-icon-${label}`} />
          <Text style={styles.small}>{label}</Text>
          {value !== null && partial && <Text style={styles.small}>At least</Text>}
          <Text style={styles.tileValue}>{value === null ? "—" : (Math.round(value * progress * 10) / 10).toLocaleString()}</Text>
          {value !== null && <Text style={styles.small}>{unit}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "space-between", gap: 4, marginTop: 8 },
  dotItem: { flex: 1, alignItems: "center", gap: 8 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: WRAP_INK, padding: 2 },
  dotFill: { flex: 1, borderRadius: 9, backgroundColor: WRAP_INK },
  chartArea: { gap: 8 },
  chart: { minHeight: 116, flexDirection: "row", alignItems: "flex-end", gap: 4 },
  column: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  barLabel: { color: WRAP_INK, fontSize: 12, maxWidth: "100%" },
  bar: { width: "58%", borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: "#FFE09F" },
  dayLabels: { flexDirection: "row", gap: 4 },
  dayLabel: { flex: 1, textAlign: "center" },
  small: { fontSize: 14, lineHeight: 20, color: WRAP_INK },
  macro: { alignItems: "center", gap: 12 },
  macroLegend: { alignSelf: "stretch", gap: 8 },
  macroItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: GALLERY_GAP },
  galleryTile: { padding: TILE_PAD, gap: TILE_PAD, borderRadius: 12, backgroundColor: "#FFFFFF18", overflow: "hidden" },
  galleryMark: { height: PHOTO_HEIGHT, borderRadius: 8, backgroundColor: "#FFFFFF10", alignItems: "center", justifyContent: "center" },
  moreCount: { fontFamily: fonts.display, fontSize: 28, color: WRAP_INK },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flex: 1, minWidth: 82, padding: 8, gap: 4, backgroundColor: "#FFFFFF18", borderRadius: 12 },
  tileValue: { fontFamily: fonts.display, fontSize: 24, color: WRAP_INK },
});
