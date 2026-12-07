import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, Text, View, type ImageSourcePropType } from "react-native";
import type { Kind } from "../recipes/types";
import { useTheme, type Palette } from "./theme";

/** Stable across sessions; colors are semantic theme tokens, never persisted color values. */
export function cover_color(id: string, colors: Palette): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return [colors.accentTint, colors.surface, colors.raised][hash % 3];
}
export function RecipeCover({
  id,
  title,
  kind,
  uri,
  source,
  width,
  height = 120,
}: {
  id: string;
  title: string;
  kind: Kind;
  uri?: string | null;
  source?: ImageSourcePropType | null;
  width?: number;
  height?: number;
}) {
  const { colors, type } = useTheme();
  const [failed, set_failed] = useState(false);
  return (
    <View
      accessible={false}
      style={{
        width,
        minHeight: height,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: cover_color(id, colors),
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {(source || uri) && !failed ? (
        <Image
          source={source ?? { uri: uri! }}
          style={{ width: "100%", height }}
          resizeMode="cover"
          onError={() => set_failed(true)}
          accessible={false}
        />
      ) : (
        <View style={{ padding: 12, gap: 6, alignItems: "center" }}>
          <Ionicons
            name={kind === "cocktail" ? "wine-outline" : "restaurant-outline"}
            size={28}
            color={colors.accentInk}
            accessible={false}
          />
          <Text style={[type.body, { textAlign: "center", fontWeight: "600" }]}>{title}</Text>
        </View>
      )}
    </View>
  );
}
