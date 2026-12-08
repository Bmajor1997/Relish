import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { useTheme } from "../ui/theme";
import { day_label } from "./mealPlan";

/** Seven visible days, with week paging rather than a horizontally scrolling month. */
export function PlanDays({
  days,
  day,
  onSelect,
  counts = new Map(),
  today = new Date(),
}: {
  days: string[];
  day: string;
  onSelect: (key: string) => void;
  counts?: Map<string, number>;
  today?: Date;
}) {
  const { colors, type } = useTheme();
  const start = Math.floor(Math.max(0, days.indexOf(day)) / 7) * 7;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        {([-1, 1] as const).map((direction) => {
          const next = start + direction * 7;
          const disabled = next < 0 || next >= days.length;
          return (
            <Pressable
              key={direction}
              accessibilityRole="button"
              accessibilityLabel={direction < 0 ? "Previous week" : "Next week"}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => onSelect(days[next])}
              style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons
                name={direction < 0 ? "chevron-back" : "chevron-forward"}
                size={20}
                color={disabled ? colors.muted : colors.accentInk}
                accessible={false}
              />
            </Pressable>
          );
        })}
        <Text style={[type.muted, { position: "absolute", left: "25%", right: "25%", textAlign: "center" }]} pointerEvents="none">
          Week ahead
        </Text>
      </View>
      <SegmentedTabs
        accessibility_label="Day"
        selected_key={day}
        onSelect={onSelect}
        items={days.slice(start, start + 7).map((key) => {
          const date = new Date(`${key}T12:00:00`);
          const count = counts.get(key) ?? 0;
          return {
            key,
            label: `${date.toLocaleDateString("en-US", { weekday: "short" })}\n${date.getDate()}${count ? " •" : ""}`,
            accessibility_label: `${day_label(key, today)}${count ? `, ${count} planned ${count === 1 ? "meal" : "meals"}` : ", nothing planned"}`,
          };
        })}
      />
    </View>
  );
}
