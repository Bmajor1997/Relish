// The Log's calorie ring: today's calories toward the goal, split into one colored arc per source (protein, carbs,
// fat, alcohol, other). The arcs meet with no gap or divider line; each one's rounded end overlaps the next arc's
// start, like an activity ring. Without a goal the ring is the whole day, so it shows the mix on its own.
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, G } from "react-native-svg";
import { ring_arcs, type BarSection, type MacroKey } from "../health/macros";
import { useTheme } from "../ui/theme";

export const RING_SIZE = 128;
export const RING_STROKE = 14;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One arc's dash for a ring of this size: drawn from the top to `end` of the ring, with its round caps inside. */
export function arc_dash(end: number, size?: number, stroke?: number): { length: number; circumference: number } {
  // Called from useAnimatedProps on the UI thread, so it must be a worklet (plain JS functions can't run there).
  "worklet";
  // Worklets capture references in the body, but not in default parameter initializers.
  // Resolve these here so the UI runtime receives the constants in the serialized closure.
  const ring_size = size ?? RING_SIZE;
  const ring_stroke = stroke ?? RING_STROKE;
  const circumference = 2 * Math.PI * ((ring_size - ring_stroke) / 2);
  // The round caps add half the stroke at each end, so the dash is a stroke shorter to keep the arc's true length.
  return { length: Math.max(0, end * circumference - ring_stroke), circumference };
}

function RingArc({ id, end, color, progress }: { id: MacroKey; end: number; color: string; progress: SharedValue<number> }) {
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const animated = useAnimatedProps(() => {
    const { length, circumference } = arc_dash(end * progress.get());
    return { strokeDasharray: [length, circumference] };
  });
  return (
    <AnimatedCircle
      testID={`ring-${id}`}
      cx={RING_SIZE / 2}
      cy={RING_SIZE / 2}
      r={radius}
      fill="none"
      stroke={color}
      strokeWidth={RING_STROKE}
      strokeLinecap="round"
      strokeDashoffset={-RING_STROKE / 2}
      animatedProps={animated}
    />
  );
}

export function MacroRing({ sections, children }: { sections: readonly BarSection[]; children?: ReactNode }) {
  const { colors } = useTheme();
  // The ring sweeps in when the Log opens; with Reduce motion on it's simply there.
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    // A soft spring (clamped, so no arc ever sweeps past its share), instead of a straight timed sweep.
    progress.set(reduced ? 1 : withSpring(1, { damping: 20, stiffness: 90, overshootClamping: true }));
  }, [progress, reduced]);
  // Longest first: each shorter arc is drawn over the one before, so every boundary is the next arc's rounded end.
  const arcs = ring_arcs(sections)
    .filter((arc) => arc.end > arc.start)
    .reverse();
  const half = RING_SIZE / 2;
  return (
    <View testID="calorie-ring" style={{ width: RING_SIZE, height: RING_SIZE, alignItems: "center", justifyContent: "center" }}>
      <Svg width={RING_SIZE} height={RING_SIZE} style={{ position: "absolute" }} accessible={false}>
        <G rotation={-90} origin={`${half}, ${half}`}>
          <Circle cx={half} cy={half} r={(RING_SIZE - RING_STROKE) / 2} fill="none" stroke={colors.raised} strokeWidth={RING_STROKE} />
          {arcs.map((arc) => (
            <RingArc key={arc.key} id={arc.key} end={arc.end} color={colors[`macro_${arc.key}`]} progress={progress} />
          ))}
        </G>
      </Svg>
      {children}
    </View>
  );
}
