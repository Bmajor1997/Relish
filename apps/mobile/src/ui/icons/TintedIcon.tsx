// An icon on a soft circle of its own color (the color at about 18% opacity): 32 points across with a 20-point icon
// by default. Decorative, like the icons themselves.
import type { ComponentType } from "react";
import { View } from "react-native";
import type { IconProps } from "./glyphs";

export const TINT_ALPHA = "2E"; // 0x2E / 0xFF ≈ 18%

export function TintedIcon({
  icon: Icon,
  color,
  size = 32,
  testID,
}: {
  icon: ComponentType<IconProps>;
  color: string;
  size?: number;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `${color}${TINT_ALPHA}`,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon size={Math.round(size * 0.625)} color={color} />
    </View>
  );
}
