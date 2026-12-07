import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { format_minutes } from "../recipes/format";
import { explore_title, type ExploreResult } from "../recipes/exploreCatalog";
import { CardLabel } from "../ui/CardLabel";
import { RecipeCover } from "../ui/RecipeCover";
import { useTheme } from "../ui/theme";

export function ExploreCard({
  entry,
  width,
  saved,
  busy,
  on_open,
  on_bookmark,
}: {
  entry: ExploreResult;
  width: number;
  saved: boolean;
  busy: boolean;
  on_open: () => void;
  on_bookmark: () => void;
}) {
  const { colors, type } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { dish, minutes, label, version, ingredient_match } = entry;
  const title = explore_title(dish.name);
  const kind = dish.kind === "meal" ? "Meal" : "Drink";
  const time = minutes === null ? "Time unavailable" : minutes === 0 ? "Under 1 min" : format_minutes(minutes);
  return (
    <View
      testID={`explore-card-${dish.id}`}
      style={{ width, flex: 1, backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden" }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${kind}, ${time}${label ? `, ${label.toLowerCase()}` : ""}${version ? `, ${version} version` : ""}${ingredient_match ? ", matched by ingredient" : ""}`}
        accessibilityHint="Opens the recipe"
        onPress={on_open}
        style={{ flex: 1 }}
      >
        <View style={{ height: width * 0.75, overflow: "hidden" }}>
          <RecipeCover id={dish.id} title={title} kind={dish.kind} source={dish.source} width={width} height={width * 0.75} />
        </View>
        <View style={{ padding: 12, gap: 6 }}>
          <Text numberOfLines={2} style={[type.body, { fontWeight: "600", lineHeight: 22, minHeight: 44 * fontScale }]}>
            {title}
          </Text>
          <Text style={type.muted}>{`${kind} · ${time}`}</Text>
          <View style={{ minHeight: 28 * fontScale }}>{!!label && <CardLabel label={label} />}</View>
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
