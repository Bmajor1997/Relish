// Color-vision checks for tests: Machado, Oliveira and Fernandes (2009) full-severity protanopia and deuteranopia,
// and the CIE76 color difference (ΔE) in CIELAB. About 2.3 is just noticeable; 10 or more is clearly a different color.
import { hex_rgb } from "../src/ui/contrast";

const to_linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const;
export type Vision = "normal" | keyof typeof MATRICES;
export const VISIONS: Vision[] = ["normal", "protanopia", "deuteranopia"];

/** Linear RGB as seen with the given color vision. */
function seen(hex: string, vision: Vision): number[] {
  const rgb = hex_rgb(hex).map(to_linear);
  if (vision === "normal") return rgb;
  return MATRICES[vision].map((row) => Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])));
}

function lab([r, g, b]: number[]): number[] {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** How different two colors look with the given color vision (CIE76 ΔE). */
export function color_difference(a: string, b: string, vision: Vision = "normal"): number {
  const p = lab(seen(a, vision));
  const q = lab(seen(b, vision));
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
