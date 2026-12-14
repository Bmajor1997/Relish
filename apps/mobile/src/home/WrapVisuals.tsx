import { FlatList, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import type { SundayWrap } from "../log/sundayWrap";
import { dish_by_id } from "../recipes/dishById";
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

export function FoodShapes() {
  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 360 740" preserveAspectRatio="xMidYMid slice">
        <Circle cx="350" cy="136" r="126" fill="none" stroke="#FFFFFF22" strokeWidth="2" />
        <Circle cx="350" cy="136" r="105" fill="none" stroke="#FFFFFF1C" strokeWidth="2" />
        <Circle cx="-6" cy="664" r="116" fill="none" stroke="#FFFFFF22" strokeWidth="16" />
        <Path
          d="M50 564c-44-36 37-61 9-106M91 567c-41-31 39-61 8-108"
          fill="none"
          stroke="#FFFFFF20"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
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

export function CalorieChart({ wrap }: { wrap: SundayWrap }) {
  const max = Math.max(1, wrap.goal ?? 0, ...wrap.days.map((day) => day.calories ?? 0));
  return (
    <View>
      <View style={styles.chart}>
        {wrap.goal !== null && (
          <View accessible={false} pointerEvents="none" style={[styles.goal, { bottom: `${(wrap.goal / max) * 100}%` }]} />
        )}
        {wrap.days.map((day) => (
          <View
            key={day.date}
            style={[styles.column, styles.chartColumn]}
            accessible
            accessibilityLabel={`${weekday(day.date)}, ${!day.count ? "nothing logged" : day.calories === null ? "calories unknown" : `${day.partial ? "at least " : day.estimated ? "about " : ""}${day.calories.toLocaleString()} calories`}`}
          >
            {day.calories === null ? (
              <Text style={styles.small}>—</Text>
            ) : (
              <View style={[styles.bar, { height: `${(day.calories / max) * 100}%`, opacity: day.partial ? 0.5 : 1 }]} />
            )}
          </View>
        ))}
      </View>
      <View style={styles.dots} accessible={false}>
        {wrap.days.map((day) => (
          <View key={day.date} style={styles.column}>
            <Text style={styles.small}>{LETTERS[date_from_key(day.date).getDay()]}</Text>
          </View>
        ))}
      </View>
      {wrap.goal !== null && <Text style={styles.small}>{`Dashed line · ${wrap.goal.toLocaleString()} calorie goal`}</Text>}
      {wrap.days.some((day) => day.partial) && <Text style={styles.small}>Lighter bars show partial totals.</Text>}
    </View>
  );
}

export function PlateDonut({ macros }: { macros: SundayWrap["macros"] }) {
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
                strokeDasharray={[(perimeter * weight) / sum, perimeter]}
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

export function RecipeGallery({ recipes }: { recipes: SundayWrap["recipes"] }) {
  return (
    <FlatList
      horizontal
      data={recipes}
      keyExtractor={(item) => item.title}
      contentContainerStyle={styles.gallery}
      initialNumToRender={4}
      renderItem={({ item }) => (
        <View style={styles.recipe}>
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
      )}
    />
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "space-between", gap: 4, marginTop: 8 },
  dotItem: { flex: 1, alignItems: "center", gap: 8 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: WRAP_INK, padding: 2 },
  dotFill: { flex: 1, borderRadius: 9, backgroundColor: WRAP_INK },
  chart: { height: 120, flexDirection: "row", alignItems: "flex-end", gap: 4, paddingTop: 8 },
  column: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  chartColumn: { height: "100%" },
  bar: { width: "58%", minHeight: 2, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: "#FFE09F" },
  goal: { position: "absolute", left: 0, right: 0, borderTopWidth: 1, borderStyle: "dashed", borderColor: WRAP_INK, zIndex: 1 },
  small: { fontSize: 14, lineHeight: 20, color: WRAP_INK },
  macro: { alignItems: "center", gap: 12 },
  macroLegend: { alignSelf: "stretch", gap: 8 },
  macroItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  gallery: { gap: 12 },
  recipe: { width: 96, gap: 8 },
});
