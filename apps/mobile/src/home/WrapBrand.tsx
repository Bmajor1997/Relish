import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Stop, LinearGradient as SvgGradient } from "react-native-svg";
import { fonts } from "../ui/theme";

export const WRAP_BASE = "#0F0F10";
export const MARK_DISC = "#1C1C1E";
export const MARK_COLORS = ["#F37967", "#F9BA56"] as const;
const GLOWS = ["#F3796773", "#F9BA5666", "#F9916670", "#F3A85666"] as const;

// The ring is 2.5 points wide at every size, so its outer edge matches WrapMark's gradient border exactly.
export const RING_WIDTH = 2.5;
/** A short pause after Home appears, so the eye has landed before the ring starts; the R shows alone meanwhile. */
export const DRAW_DELAY_MS = 400;
/** The sweep itself: slow enough to be clearly seen, eased in and out. */
export const DRAW_MS = 1400;
export const POP_MS = 450;
export const REST_MS = 4000;
const POP_SCALE = 1.12;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** How far round the ring is drawn: "none" before the Wrap's state is known, "draw" to sweep it in, "full" when done. */
export type RingState = "none" | "draw" | "full";

/** How much of the ring shows without motion: a watched ring is always whole, and reduced motion skips the sweep. */
export function ring_shown(ring: RingState, still: boolean, muted: boolean): number {
  if (muted) return 1;
  if (ring === "none") return 0;
  return still || ring === "full" ? 1 : 0;
}

/** One pop toward the viewer: up to about 1.12, a slight overshoot below 1, then still. About 450 ms. */
function pop() {
  return withSequence(
    withTiming(POP_SCALE, { duration: 170, easing: Easing.out(Easing.quad) }),
    withTiming(0.97, { duration: 150, easing: Easing.inOut(Easing.quad) }),
    withTiming(1, { duration: 130, easing: Easing.out(Easing.quad) }),
  );
}

/**
 * The Relish mark for Home's Weekly Wrap button. The ring is an SVG stroke that can sweep in clockwise from 12 o'clock
 * (a 400 ms pause, then a 1.4-second eased sweep), and once it closes the dark disc with its R can bounce toward the
 * viewer: two pops, a 4-second rest, repeated while `bounce` is on.
 * Only the disc and R scale; the ring and the button's tap area stay still. With `muted` (watched) the ring is that
 * color, fully drawn and still; with reduced motion the ring is drawn at once and nothing bounces.
 */
export function AnimatedWrapMark({ size, muted, ring, bounce }: { size: number; muted?: string; ring: RingState; bounce: boolean }) {
  const reduced = useReducedMotion();
  const still = reduced || !!muted;
  const radius = (size - RING_WIDTH) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = useSharedValue(ring_shown(ring, still, !!muted));
  const scale = useSharedValue(1);
  const bounced = useRef(false);

  useEffect(() => {
    cancelAnimation(progress);
    if (!still && ring === "draw") {
      progress.set(0);
      progress.set(withDelay(DRAW_DELAY_MS, withTiming(1, { duration: DRAW_MS, easing: Easing.inOut(Easing.cubic) })));
    } else progress.set(ring_shown(ring, still, !!muted));
  }, [ring, still, muted, progress]);

  const moving = bounce && !still && ring !== "none";
  useEffect(() => {
    if (!moving) {
      cancelAnimation(scale);
      scale.set(1);
      return;
    }
    // The first pairs wait for the ring to close; later visits start straight away.
    const wait = !bounced.current && ring === "draw" ? DRAW_DELAY_MS + DRAW_MS : 0;
    bounced.current = true;
    scale.set(withDelay(wait, withRepeat(withSequence(pop(), pop(), withDelay(REST_MS, withTiming(1, { duration: 0 }))), -1)));
    return () => {
      cancelAnimation(scale);
      scale.set(1);
    };
  }, [moving, ring, scale]);

  const ring_props = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - progress.get()) }));
  const disc_style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const inner = size - RING_WIDTH * 2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="wrap-mark-animated"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          {/* The circle is turned -90° so its stroke starts at 12 o'clock; these ends turn with it, so on screen the
              gradient runs top left to bottom right like WrapMark and the app icon. */}
          <SvgGradient id="wrap-ring" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={MARK_COLORS[0]} />
            <Stop offset="1" stopColor={MARK_COLORS[1]} />
          </SvgGradient>
        </Defs>
        <AnimatedCircle
          testID="wrap-ring"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={muted ?? "url(#wrap-ring)"}
          strokeWidth={RING_WIDTH}
          strokeDasharray={[circumference, circumference]}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
          animatedProps={ring_props}
        />
      </Svg>
      <Animated.View
        testID="wrap-disc"
        style={[
          styles.disc,
          { position: "absolute", top: RING_WIDTH, left: RING_WIDTH, width: inner, height: inner, borderRadius: inner / 2 },
          disc_style,
        ]}
      >
        <Text allowFontScaling={false} style={[styles.mark, { fontSize: size * 0.68, lineHeight: size - 5 }]}>
          R
        </Text>
      </Animated.View>
    </View>
  );
}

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
        locations={[0, 0.72, 1]}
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
