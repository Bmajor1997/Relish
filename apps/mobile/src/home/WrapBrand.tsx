import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../ui/theme";

export const WRAP_BASE = "#0F0F10";
export const MARK_DISC = "#1C1C1E";
export const MARK_COLORS = ["#F37967", "#F9BA56"] as const;
const GLOWS = ["#F379673D", "#F9BA5638", "#F9916640", "#F3A85638"] as const;

export function WrapMark({ size, muted }: { size: number; muted?: string }) {
  return (
    <LinearGradient
      colors={muted ? [muted, muted] : MARK_COLORS}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, padding: 2.5 }}
    >
      <View style={[styles.disc, { borderRadius: size / 2 }]}>
        <Text allowFontScaling={false} style={[styles.mark, { fontSize: size * 0.68, lineHeight: size - 5 }]}>
          R
        </Text>
      </View>
    </LinearGradient>
  );
}

export function WrapGlow({ step }: { step: number }) {
  const x = step % 2;
  const y = step % 3 === 0 ? 0 : 1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
      <LinearGradient
        colors={[GLOWS[step % GLOWS.length], WRAP_BASE, WRAP_BASE]}
        locations={[0, 0.62, 1]}
        start={{ x, y }}
        end={{ x: 1 - x, y: 1 - y }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { backgroundColor: MARK_DISC, flex: 1, alignItems: "center", justifyContent: "center" },
  mark: { fontFamily: fonts.display, color: "#FFFFFF", includeFontPadding: false, textAlign: "center" },
});
