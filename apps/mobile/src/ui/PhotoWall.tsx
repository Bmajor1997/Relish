import Animated, { useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { RecipeCover } from "./RecipeCover";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import { usePreferences } from "../settings/PreferencesProvider";
import { useTips } from "../tips/TipsProvider";
import { TipBubble } from "./TipBubble";
import { useOpenWallDish } from "../recipes/useOpenWallDish";
import { useTheme, useThemedStyles, type Palette } from "./theme";
import { row_motion, WALL_GAP, WALL_TILE } from "./wallMotion";
import { WALL_ROWS, type WallPhoto } from "./wallPhotos";
import { pressed_style } from "./pressed";

/** Turns on the wall's motion unless the phone's "reduce motion" setting is on. */
export function useReduceMotion() {
  const [reduce, set_reduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => live && set_reduce(on),
      () => undefined,
    );
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", set_reduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

function Row({
  photos,
  reverse,
  still,
  held,
  on_hold,
  onOpen,
}: {
  photos: WallPhoto[];
  reverse: boolean;
  still: boolean;
  /** A finger is on the wall: both rows pause where they are, so a photo is easy to tap. */
  held: boolean;
  on_hold: (down: boolean) => void;
  onOpen: (dish: WallPhoto) => void;
}) {
  const styles = useThemedStyles(create_styles);
  const motion = row_motion(photos.length, reverse);
  const progress = useSharedValue(0);
  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    progress.set((progress.get() + Math.min(timeSincePreviousFrame ?? 0, 64) / motion.durationMs) % 1);
  }, false);
  useEffect(() => {
    frame.setActive(!still && !held);
    if (still) progress.set(0);
    return () => frame.setActive(false);
  }, [frame, still, held, progress]);
  const row_style = useAnimatedStyle(() => ({ transform: [{ translateX: motion.from + (motion.to - motion.from) * progress.get() }] }));
  return (
    <Animated.View style={[styles.row, row_style]}>
      {[...photos, ...photos].map((dish, i) => {
        // The second copy only exists to make the loop seamless, so screen readers skip it.
        const copy = i >= photos.length;
        return (
          <Pressable
            key={i}
            onPress={() => onOpen(dish)}
            onPressIn={() => on_hold(true)}
            onPressOut={() => on_hold(false)}
            accessible={!copy}
            importantForAccessibility={copy ? "no-hide-descendants" : "auto"}
            accessibilityRole="button"
            accessibilityLabel={`${dish.name}. Open the recipe.`}
            style={({ pressed }) => pressed_style(pressed)}
          >
            <RecipeCover
              id={dish.name}
              title={dish.name}
              kind={dish.kind}
              source={dish.source}
              width={WALL_TILE}
              height={WALL_TILE}
              fade_in
            />
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

/** Two rows of dishes and drinks drifting past in opposite directions, like a menu going by. Tap one to open its recipe. */
export function PhotoWall({ scrolling = false }: { scrolling?: boolean }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const systemReduceMotion = useReduceMotion();
  const preferences = usePreferences();
  const reduced = useReducedMotion();
  const still = reduced || systemReduceMotion || !preferences.ready || preferences.values.pausePhotoWall;
  const open_dish = useOpenWallDish();
  const tips = useTips();
  const [held, set_held] = useState(false);
  const open = (dish: WallPhoto) => {
    tips.mark_seen("photo-wall");
    open_dish(dish);
  };
  return (
    <View style={styles.wrap}>
      <View
        style={styles.wall}
        onTouchStart={() => set_held(true)}
        onTouchEnd={() => set_held(false)}
        onTouchCancel={() => set_held(false)}
      >
        <View style={{ marginLeft: -40 }}>
          <Row photos={WALL_ROWS[0]} reverse={false} still={still} held={held || scrolling} on_hold={set_held} onOpen={open} />
        </View>
        <View style={{ marginLeft: -100 }}>
          <Row photos={WALL_ROWS[1]} reverse still={still} held={held || scrolling} on_hold={set_held} onOpen={open} />
        </View>
        <LinearGradient
          pointerEvents="none"
          colors={[colors.background, colors.backgroundTransparent]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 28 }}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[colors.backgroundTransparent, colors.background]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 28 }}
        />
      </View>
      {tips.is_due("photo-wall") && (
        <TipBubble text="Tap any photo to see its recipe." arrow="up" on_dismiss={() => tips.mark_seen("photo-wall")} style={styles.tip} />
      )}
      <View style={styles.caption}>
        <Text style={type.muted}>Tap any photo for its recipe</Text>
      </View>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { marginTop: 20 },
    wall: { height: 2 * WALL_TILE + WALL_GAP, overflow: "hidden" },
    row: { flexDirection: "row", gap: WALL_GAP, marginBottom: WALL_GAP },
    tile: { width: WALL_TILE, height: WALL_TILE, borderRadius: 16, backgroundColor: colors.surface },
    caption: { paddingHorizontal: 20, marginTop: 12 },
    tip: { marginHorizontal: 16, marginTop: 12 },
  });
