import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs, usePathname } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCamera } from "../../camera/CameraProvider";
import { kitchen_dot, kitchen_tab_label } from "../../home/kitchenStatus";
import { useUntickedCount } from "../../planner/useUntickedCount";
import { useTips } from "../../tips/TipsProvider";
import { TipBubble } from "../../ui/TipBubble";
import { useTheme, useThemedStyles, type Palette } from "../../ui/theme";
import { pressed_style } from "../../ui/pressed";

/**
 * The camera button: a wide "Snap" pill built into the middle of the tab bar (two tabs on each side).
 * It sits inside the bar, so it never covers a recipe, and it opens the camera instead of a page.
 */
function SnapTabButton() {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { open_camera } = useCamera();
  const tips = useTips();
  return (
    <View style={styles.slot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Snap"
        accessibilityHint="Opens the camera to photograph a meal or a cocktail"
        onPress={() => {
          tips.mark_seen("snap");
          open_camera();
        }}
        hitSlop={6}
        style={({ pressed }) => [styles.pill, pressed_style(pressed)]}
      >
        <Ionicons name="camera" size={22} color={colors.accentText} />
        <Text style={styles.label} maxFontSizeMultiplier={1.2} numberOfLines={1}>
          Snap
        </Text>
      </Pressable>
    </View>
  );
}

/** The tab bar's height. On Android phones with Back, Home and Recents buttons the bar grows, because those buttons
 * cover its lower part and would take the taps meant for Snap. */
export const tab_bar_height = (bottom_inset: number) => (Platform.OS === "android" ? Math.max(78, 54 + bottom_inset) : 78);

/** The Kitchen tab's icon, with a small accent dot while the shopping list has unticked items. Decorative: the tab's
 * label says the count ("Kitchen, 12 items to buy"). */
export function KitchenIcon({ color, dot }: { color: string; dot: boolean }) {
  const { colors } = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Ionicons name="restaurant-outline" size={26} color={color} />
      {dot && (
        <View
          testID="kitchen-dot"
          style={{
            position: "absolute",
            top: -1,
            right: -3,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.accent,
            borderWidth: 2,
            borderColor: colors.surface,
          }}
        />
      )}
    </View>
  );
}

/** A tab's word, on one line. Five share the phone's width, so it grows a little with the phone's text size and then
 * stops, rather than being cut to "Kitch…". Screen readers use the tab's own label. */
export function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontSize: 12, fontWeight: "600" }}>
      {children}
    </Text>
  );
}

/**
 * What a screen reader says for a tab. With a drawn label (TabLabel) the tab bar gives none of its own, and the phone
 * would read the icon's hidden character instead. Android adds "tab, 2 of 5" itself; the iPhone needs it in words.
 */
export function spoken_tab(name: string, position: number): string {
  return Platform.OS === "ios" ? `${name}, tab, ${position} of 5` : name;
}

export default function TabsLayout() {
  const { colors } = useTheme();
  // The shopping list's unticked items, on the Kitchen tab: kept current as items are added, ticked or removed.
  const unticked = useUntickedCount() ?? 0;
  const height = tab_bar_height(useSafeAreaInsets().bottom);
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height, paddingTop: 8 },
          tabBarActiveTintColor: colors.accentInk,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabel: TabLabel,
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Home",
            tabBarAccessibilityLabel: spoken_tab("Home", 1),
            tabBarIcon: ({ color }) => <Ionicons name="home-outline" size={26} color={color as string} />,
          }}
        />
        <Tabs.Screen
          name="explore"
          options={{
            title: "Explore",
            tabBarAccessibilityLabel: spoken_tab("Explore", 2),
            tabBarIcon: ({ color }) => <Ionicons name="compass-outline" size={26} color={color as string} />,
          }}
        />
        <Tabs.Screen name="camera" options={{ title: "Camera", tabBarButton: () => <SnapTabButton /> }} />
        <Tabs.Screen
          name="saved"
          options={{
            title: "Kitchen",
            tabBarIcon: ({ color }) => <KitchenIcon color={color as string} dot={kitchen_dot(unticked)} />,
            tabBarAccessibilityLabel: kitchen_tab_label(unticked),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: "Settings",
            tabBarAccessibilityLabel: spoken_tab("Settings", 5),
            tabBarIcon: ({ color }) => <Ionicons name="settings-outline" size={26} color={color as string} />,
          }}
        />
      </Tabs>
      <SnapTip bottom={height} />
    </View>
  );
}

/** Teach the camera on Home without covering content while someone is exploring or using Kitchen. */
function SnapTip({ bottom }: { bottom: number }) {
  const tips = useTips();
  const path = usePathname();
  if (path !== "/" || !tips.is_due("snap")) return null;
  return (
    <View style={{ position: "absolute", left: 16, right: 16, bottom }} pointerEvents="box-none">
      <TipBubble text="Snap a meal or drink to get its recipe." arrow="down" on_dismiss={() => tips.mark_seen("snap")} />
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    slot: { flex: 1.5, alignItems: "center", justifyContent: "flex-start", paddingTop: 2 },
    pill: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      borderRadius: 22,
      backgroundColor: colors.accent,
    },
    label: { color: colors.accentText, fontSize: 16, fontWeight: "700" },
  });
