// WCAG 2.x contrast between two opaque colors ("#RRGGBB"), used by the tests that keep every theme color pair readable.

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** The red, green and blue of "#RRGGBB", 0 to 255. */
export function hex_rgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a #RRGGBB color: ${hex}`);
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relative_luminance(hex: string): number {
  const [r, g, b] = hex_rgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. Body text needs 4.5, large text and UI parts 3. */
export function contrast_ratio(a: string, b: string): number {
  const x = relative_luminance(a);
  const y = relative_luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
