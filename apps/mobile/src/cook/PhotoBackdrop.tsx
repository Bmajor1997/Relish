import { useMemo, type ReactNode } from "react";
import { Image, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { useApp } from "../AppContext";
import { dish_by_id } from "../recipes/dishById";
import { ThemeOverride, useTheme } from "../ui/theme";
import type { ReadyRecipe } from "./keptPlaces";
import { photo_palette, PHOTO_COVER } from "./photoPalette";

/** The photo is drawn this much smaller and then enlarged, so a strong blur costs the phone very little. */
const SMALLER = 4;

/** The recipe's own photo, blurred so the meal is there as colour and shape but never in the way of a word, behind a whole screen. Without a photo the page stays plain. */
export function PhotoBackdrop({ current, children }: { current: ReadyRecipe; children: ReactNode }) {
  const { api } = useApp();
  const { scheme, colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const over_photo = useMemo(() => photo_palette(colors, scheme), [colors, scheme]);
  // Only a photo that is already here: nothing is looked up or made for a background.
  const kept = current.image.status === "ready" ? api.image_uri(current.image.url) : null;
  const uri = current.localPhoto ?? kept;
  const source = dish_by_id(current.bundledId ?? current.coverDishId)?.source ?? (uri ? { uri } : null);
  if (!source) return <View style={{ flex: 1, backgroundColor: colors.background }}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, overflow: "hidden" }}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
        testID="cook-backdrop"
      >
        <Image
          source={source as number}
          resizeMode="cover"
          resizeMethod="resize"
          blurRadius={Platform.OS === "ios" ? 24 : 6}
          style={{
            position: "absolute",
            left: (width - width / SMALLER) / 2,
            top: (height - height / SMALLER) / 2,
            width: width / SMALLER,
            height: height / SMALLER,
            // A little past the sides, where a blur fades out.
            transform: [{ scale: SMALLER * 1.25 }],
          }}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: PHOTO_COVER }]} />
      </View>
      <ThemeOverride colors={over_photo}>{children}</ThemeOverride>
    </View>
  );
}
