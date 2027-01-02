// When a touch on a cooking step is a swipe to another step. Kept apart from StepSwipe.tsx so tests can read it.

/** Touches this close to a side belong to the phone: both sides go back on Android, the left one on an iPhone. */
const EDGE = 24;
const DISTANCE = 56;
const FLICK_DISTANCE = 24;
const FLICK_SPEED = 0.35;

type Movement = { dx: number; dy: number; fingers: number };
/** Clearly sideways, with one finger, and not from the edge. Anything else stays with scrolling and the phone. */
export function is_swipe({ dx, dy, fingers }: Movement, start_x: number, width: number): boolean {
  return fingers === 1 && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5 && start_x > EDGE && start_x < width - EDGE;
}

/** The step a finished swipe asks for: 1 for the next (to the left), -1 for the one before, 0 when it was too small. */
export function swipe_step({ dx, vx }: { dx: number; vx: number }): -1 | 0 | 1 {
  const far = Math.abs(dx) >= DISTANCE;
  const quick = Math.abs(dx) >= FLICK_DISTANCE && Math.abs(vx) >= FLICK_SPEED && Math.sign(vx) === Math.sign(dx);
  // Dragged out and flicked back: a change of mind.
  const back = Math.abs(vx) >= FLICK_SPEED && Math.sign(vx) !== Math.sign(dx);
  if (!(far || quick) || back) return 0;
  return dx < 0 ? 1 : -1;
}
