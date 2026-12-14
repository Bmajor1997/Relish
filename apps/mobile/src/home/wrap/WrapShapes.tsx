// Decorative shapes behind a Wrap slide's words: plate rims, steam curls, brush strokes and scattered seeds, drawn in a
// tone a little lighter than the slide. Pure decoration: hidden from screen readers and never under the text's center.
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

export type WrapMotif = "plates" | "steam" | "brush" | "seeds";

export function WrapShapes({ motif, color }: { motif: WrapMotif; color: string }) {
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 360 780" preserveAspectRatio="xMidYMid slice">
        {motif === "plates" && (
          <>
            {/* A plate seen from above, off the top right corner, and a smaller one bottom left. */}
            <Circle cx={330} cy={60} r={150} stroke={color} strokeWidth={22} fill="none" />
            <Circle cx={330} cy={60} r={96} stroke={color} strokeWidth={6} fill="none" />
            <Circle cx={20} cy={730} r={110} stroke={color} strokeWidth={18} fill="none" />
            <Circle cx={20} cy={730} r={66} stroke={color} strokeWidth={5} fill="none" />
          </>
        )}
        {motif === "steam" && (
          <>
            {[40, 120, 200].map((x, i) => (
              <Path
                key={x}
                d={`M${x} ${780 - i * 20} C ${x - 40} ${640 - i * 20}, ${x + 50} ${560 - i * 20}, ${x} ${440 - i * 20} S ${x + 40} ${300 - i * 20}, ${x + 10} ${200 - i * 20}`}
                stroke={color}
                strokeWidth={16}
                strokeLinecap="round"
                fill="none"
              />
            ))}
          </>
        )}
        {motif === "brush" && (
          <>
            <Path d="M-20 130 C 80 80, 200 170, 380 90" stroke={color} strokeWidth={46} strokeLinecap="round" fill="none" />
            <Path d="M-20 690 C 110 640, 220 740, 380 660" stroke={color} strokeWidth={38} strokeLinecap="round" fill="none" />
          </>
        )}
        {motif === "seeds" && (
          <>
            {[
              [40, 80, 10],
              [300, 120, 14],
              [250, 40, 8],
              [60, 690, 12],
              [320, 700, 18],
              [180, 740, 9],
              [20, 380, 7],
              [345, 420, 10],
            ].map(([cx, cy, r]) => (
              <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={color} />
            ))}
          </>
        )}
      </Svg>
    </View>
  );
}
