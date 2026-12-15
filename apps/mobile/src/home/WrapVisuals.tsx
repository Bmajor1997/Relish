import Ionicons from "@expo/vector-icons/Ionicons";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import type { SundayWrap } from "../log/sundayWrap";
import { dish_by_id } from "../recipes/dishById";
import { fonts } from "../ui/theme";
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

export function RecipeGallery({ recipes, foods }: { recipes: SundayWrap["recipes"]; foods: SundayWrap["text_foods"] }) {
  if (!recipes.length && !foods.length) return null;
  return (
    <ScrollView horizontal style={styles.galleryScroll} contentContainerStyle={styles.gallery}>
      {recipes.map((item) => (
        <View key={item.title} style={styles.recipe}>
          <RecipeCover
            id={item.id ?? item.title}
            kind={item.kind}
            title={item.title}
            width={96}
            height={72}
            source={dish_by_id(item.id)?.source}
          />
          <Text style={styles.small} numberOfLines={3}>
            {item.title}
          </Text>
        </View>
      ))}
      {foods.map((title) => (
        <View key={title} style={styles.chip}>
          <Text style={styles.small}>{title}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function HighlightTiles({ wrap, progress }: { wrap: SundayWrap; progress: number }) {
  const tiles = [
    { label: "Water", icon: "water-outline", value: wrap.water_fl_oz || null, unit: "fl oz", partial: false },
    { label: "Fruit", icon: "nutrition-outline", value: wrap.fruit, unit: "servings", partial: wrap.fruit_partial },
    { label: "Vegetables", icon: "leaf-outline", value: wrap.veg, unit: "servings", partial: wrap.veg_partial },
  ] as const;
  return (
    <View style={styles.tiles}>
      {tiles.map(({ label, icon, value, unit, partial }) => (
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
          <Ionicons name={icon} size={20} color="#FFCD8B" accessible={false} />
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
  // flexGrow 0: a horizontal ScrollView otherwise fills the page and floats the chips far below the title.
  galleryScroll: { flexGrow: 0 },
  gallery: { gap: 12, alignItems: "flex-start" },
  chip: { maxWidth: 150, borderRadius: 12, backgroundColor: "#FFFFFF23", padding: 8 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flex: 1, minWidth: 82, padding: 8, gap: 4, backgroundColor: "#FFFFFF18", borderRadius: 12 },
  tileValue: { fontFamily: fonts.display, fontSize: 24, color: WRAP_INK },
  recipe: { width: 96, gap: 8 },
});
