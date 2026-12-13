// "Related": a row of other bundled meals and cocktails that go with the recipe on screen (see related.ts), below
// "Rate this recipe". Swipe left and right through it. Each card is the same photo card as Home's rows (photo, name
// and time, and one badge such as "Healthy choice" when it applies), and opens that recipe.
import { ScrollView, Text, View } from "react-native";
import { PhotoCard } from "../ui/PhotoCard";
import { useTheme } from "../ui/theme";
import type { CollectionDish } from "./collectionPhotos";
import { dish_minutes } from "./shelves";
import { ROW_CARD_BADGE_LIMIT } from "../health/rules";
import { useCardBadges, useCardCalories } from "./useOpenWallDish";

export function RelatedRecipes({ dishes, on_open }: { dishes: CollectionDish[]; on_open: (dish: CollectionDish) => void }) {
  const { type } = useTheme();
  const badges_for = useCardBadges();
  const calories_for = useCardCalories();
  if (!dishes.length) return null;
  return (
    <View>
      <Text style={type.heading} accessibilityRole="header">
        Related
      </Text>
      {/* Runs edge to edge, like Home's rows, so the next card peeks in and says "swipe". */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
      >
        {dishes.map((dish) => (
          <PhotoCard
            key={dish.id}
            title={dish.name}
            kind={dish.kind}
            minutes={dish_minutes(dish)}
            photoUri={null}
            photoSource={dish.source}
            width={150}
            height={180}
            onPress={() => on_open(dish)}
            badges={badges_for(dish, ROW_CARD_BADGE_LIMIT)}
            details={calories_for(dish)}
          />
        ))}
      </ScrollView>
    </View>
  );
}
