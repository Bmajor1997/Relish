// The family switcher under a recipe's title: "Margaritas" and a row of its versions (Classic · Tommy's · Grand ·
// Mango Chile), the one on screen highlighted. Tapping another opens that recipe, the same way a Related card does, so
// its ingredients, allergens, alcohol and labels are always its own. Shown only for a bundled recipe in a family.
import { Pressable, ScrollView, Text, View } from "react-native";
import { useTheme } from "../ui/theme";
import type { CollectionDish } from "./collectionPhotos";
import { family_members, family_of, short_label } from "./families";

export function FamilySwitcher({ bundled_id, on_open }: { bundled_id: string | undefined; on_open: (dish: CollectionDish) => void }) {
  const { colors, type } = useTheme();
  const family = family_of(bundled_id);
  if (!family) return null;
  const members = family_members(family);
  if (members.length < 2) return null;
  return (
    <View style={{ marginTop: 10 }} testID="family-switcher">
      <Text style={type.label} accessibilityRole="header">
        {`${family.title.toUpperCase()} · ${members.length}`}
      </Text>
      {/* Runs edge to edge, so a long family scrolls sideways and the next version peeks in. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20, marginTop: 6 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
      >
        {members.map((dish) => {
          const current = dish.id === bundled_id;
          return (
            <Pressable
              key={dish.id}
              accessibilityRole="button"
              accessibilityLabel={current ? `${dish.name}, showing now` : `Open ${dish.name}`}
              accessibilityState={{ selected: current }}
              disabled={current}
              onPress={() => on_open(dish)}
              style={({ pressed }) => ({
                minHeight: 44,
                paddingHorizontal: 14,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: current ? colors.accent : colors.border,
                backgroundColor: current ? colors.accent : colors.surface,
                justifyContent: "center",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ color: current ? colors.accentText : colors.text, fontSize: 14, fontWeight: "600" }}>
                {short_label(family, dish)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
