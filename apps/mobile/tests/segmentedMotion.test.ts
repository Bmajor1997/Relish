import { expect, it } from "vitest";
import { segment_edges, segment_move, HOME_TAB_DELAY } from "../src/ui/segmentedMotion";
it("divides any measured bar into equal adjacent segments without rounding gaps", () => {
  for (const count of [1, 3, 5, 7])
    for (const width of [0, 279, 331.5, 800]) {
      for (let index = 0; index < count; index++) {
        const edges = segment_edges(width, count, index);
        expect(edges.right - edges.left).toBeCloseTo(width / count);
        if (index) expect(edges.left).toBe(segment_edges(width, count, index - 1).right);
      }
      expect(segment_edges(width, count, count - 1).right).toBe(width);
    }
  expect(segment_edges(-10, 3, 1)).toEqual({ left: 0, right: 0 });
  expect(segment_edges(200, 0, 0)).toEqual({ left: 0, right: 0 });
});
it("chooses the leading edge by direction and caps neighbor and distant motion", () => {
  expect(segment_move(0, 1, false)).toMatchObject({ leading: "right", left_delay: 75, right_delay: 0, total: 300 });
  expect(segment_move(4, 0, false)).toMatchObject({ leading: "left", left_delay: 0, right_delay: 80, total: 380 });
  expect(segment_move(null, 2, false)).toMatchObject({ leading: "both", left_delay: 0, right_delay: 0, total: 195 });
  expect(HOME_TAB_DELAY).toBe(200);
});
it("uses no stretch, spring or stagger when reduce motion is enabled", () => {
  expect(segment_move(0, 4, true)).toEqual({
    leading: "none",
    left_delay: 0,
    right_delay: 0,
    leading_duration: 0,
    trailing_duration: 0,
    total: 90,
  });
});
