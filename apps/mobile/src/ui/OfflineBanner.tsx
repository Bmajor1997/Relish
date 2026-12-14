// One quiet line when the server can't be reached, so screens don't each show a red error: what was saved stays
// saved, and estimates and Premium checks catch up by themselves when the connection is back.
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useServerReachable } from "../api/connection";
import { useTheme, useThemedStyles, type Palette } from "./theme";

export const OFFLINE_TEXT = "You're offline. Everything you add is saved, and estimates fill in when you're back.";

export function OfflineBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const reachable = useServerReachable();
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  if (reachable) return null;
  return (
    <View
      style={[styles.banner, style]}
      accessibilityLiveRegion="polite"
      accessible
      accessibilityLabel={OFFLINE_TEXT}
      testID="offline-banner"
    >
      <Ionicons name="cloud-offline-outline" size={18} color={colors.muted} accessible={false} />
      <Text style={[type.muted, { flex: 1 }]}>{OFFLINE_TEXT}</Text>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 16,
      backgroundColor: colors.raised,
      marginBottom: 12,
    },
  });
