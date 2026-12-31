import { Image, StyleSheet, Text, View } from "react-native";
import { fonts } from "../ui/theme";
import { ENGRAVING, engraving_layout } from "./ownRecipeCoverLayout";

const cover_source: number = require("../../assets/own-recipe-cover.jpg");

/** The cover of someone's own recipe without a photo: a leather recipe journal with the recipe's name engraved on it. */
export function OwnRecipeCover({ title, width, height }: { title: string; width: number; height: number }) {
  const name = engraving_layout(title, width, height);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.cover, { width, height }]}>
      <Image source={cover_source} resizeMode="cover" style={[StyleSheet.absoluteFill, { width, height }]} accessible={false} />
      <Text
        allowFontScaling={false}
        numberOfLines={name.lines}
        testID="own-recipe-cover-name"
        style={[styles.name, { left: name.left, top: name.top, width: name.width, fontSize: name.font_size, lineHeight: name.line_height }]}
      >
        {name.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: "hidden" },
  // Gold foil pressed into the leather: the dark edge above it reads as depth.
  name: {
    position: "absolute",
    textAlign: "center",
    transform: [{ rotate: `${ENGRAVING.tilt}deg` }],
    color: "#E3B262",
    fontFamily: fonts.script,
    includeFontPadding: false,
    textShadowColor: "#1E0B06",
    textShadowOffset: { width: 0, height: -1 },
    textShadowRadius: 1,
  },
});
