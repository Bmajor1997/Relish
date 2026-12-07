export function segment_edges(width: number, count: number, index: number) {
  const safe_width = Math.max(0, Number.isFinite(width) ? width : 0);
  if (!Number.isInteger(count) || !Number.isInteger(index) || count < 1 || index < 0 || index >= count) return { left: 0, right: 0 };
  return { left: (safe_width * index) / count, right: (safe_width * (index + 1)) / count };
}
/** Duration-based Reanimated springs take 1.5 times their perceptual duration. */
export function segment_move(from: number | null, to: number, reduced: boolean) {
  if (reduced) return { leading: "none" as const, left_delay: 0, right_delay: 0, leading_duration: 0, trailing_duration: 0, total: 90 };
  if (from === null)
    return { leading: "both" as const, left_delay: 0, right_delay: 0, leading_duration: 130, trailing_duration: 130, total: 195 };
  const distant = Math.abs(to - from) > 1;
  const delay = distant ? 80 : 75;
  return {
    leading: to > from ? ("right" as const) : ("left" as const),
    left_delay: to > from ? delay : 0,
    right_delay: to > from ? 0 : delay,
    leading_duration: distant ? 180 : 140,
    trailing_duration: distant ? 200 : 150,
    total: distant ? 380 : 300,
  };
}
export const HOME_TAB_DELAY = 200;
