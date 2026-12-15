import { Image, StyleSheet, Text, View } from "react-native";
import { fonts } from "../ui/theme";

const cover_source: number = require("../../assets/own-recipe-cover.jpg");

function recipe_initial(title: string): string {
  const first = title.normalize("NFC").match(/\p{L}\p{M}*/u)?.[0] ?? "";
  const uppercase = first.toUpperCase().normalize("NFC");
  return /^\p{L}\p{M}*$/u.test(uppercase) ? uppercase : first;
}

export function OwnRecipeCover({ title, width, height }: { title: string; width: number; height: number }) {
  const initial = recipe_initial(title);
  const font_size = Math.round(Math.min(width, height) * 0.3);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.cover, { width, height }]}>
      <Image source={cover_source} resizeMode="cover" style={[StyleSheet.absoluteFill, { width, height }]} accessible={false} />
      {!!initial && (
        <Text
          allowFontScaling={false}
          testID="own-recipe-cover-initial"
          style={[styles.initial, { fontSize: font_size, lineHeight: Math.ceil(font_size * 1.18) }]}
        >
          {initial}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: "center", justifyContent: "center" },
  initial: {
    color: "#FFF4D6",
    fontFamily: fonts.display,
    includeFontPadding: false,
    textShadowColor: "#6F281D",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
