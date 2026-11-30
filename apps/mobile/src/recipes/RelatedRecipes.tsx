import { Image, Pressable, Text, View } from "react-native";
import type { CollectionDish } from "./collectionPhotos";
import { useTheme } from "../ui/theme";

export function RelatedRecipes({ dishes, on_open }: { dishes: CollectionDish[]; on_open: (dish: CollectionDish) => void }) {
  const { colors, type } = useTheme();
  if (!dishes.length) return null;
  return (
    <View>
      <Text style={type.heading} accessibilityRole="header">
        Related
      </Text>
      <View style={{ gap: 12 }}>
        {dishes.map((dish) => (
          <Pressable
            key={dish.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${dish.name} recipe`}
            onPress={() => on_open(dish)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              padding: 10,
              borderRadius: 16,
              backgroundColor: colors.surface,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Image source={dish.source} style={{ width: 72, height: 72, borderRadius: 10 }} resizeMode="cover" accessible={false} />
            <Text style={[type.body, { flex: 1 }]}>{dish.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
