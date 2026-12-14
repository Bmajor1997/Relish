// The Log, Home and Pantry share useLocalClock for "today". Found on the emulator on 2026-12-14: the Log stayed on
// yesterday overnight (no AppState change, the hourly timer not yet fired), so yesterday's eggs counted toward today.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (f: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => { unmount: () => void };
};
vi.mock("react-native", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));

const { useLocalClock, clock_moved, CLOCK_CHECK_MS } = await import("../src/ui/useLocalClock");
const { day_key } = await import("../src/planner/mealPlan");

let seen: Date[] = [];
function Probe() {
  seen.push(useLocalClock().now);
  return null;
}

describe("useLocalClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    seen = [];
  });
  afterEach(() => vi.useRealTimers());

  it("moves to the new day within the check interval, even when the hourly timer hasn't fired", async () => {
    vi.setSystemTime(new Date(2026, 11, 13, 15, 13));
    let tree: { unmount: () => void } | undefined;
    await act(async () => {
      tree = create(createElement(Probe));
    });
    expect(day_key(seen[seen.length - 1])).toBe("2026-12-13");
    // The phone slept (or the emulator was restored): the wall clock jumped to the next morning, but no timers ran.
    vi.setSystemTime(new Date(2026, 11, 14, 10, 1));
    await act(async () => {
      vi.advanceTimersByTime(CLOCK_CHECK_MS);
    });
    expect(day_key(seen[seen.length - 1])).toBe("2026-12-14");
    await act(async () => tree!.unmount());
  });

  it("doesn't re-render every check when nothing changed", async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 10, 1));
    let tree: { unmount: () => void } | undefined;
    await act(async () => {
      tree = create(createElement(Probe));
    });
    const renders = seen.length;
    await act(async () => {
      vi.advanceTimersByTime(CLOCK_CHECK_MS * 4);
    });
    expect(seen.length).toBe(renders);
    await act(async () => tree!.unmount());
  });

  it("notices local day and hour changes, and a clock set backwards", () => {
    expect(clock_moved(new Date(2026, 11, 13, 23, 59), new Date(2026, 11, 14, 0, 0))).toBe(true);
    expect(clock_moved(new Date(2026, 11, 14, 10, 1), new Date(2026, 11, 14, 10, 59))).toBe(false);
    expect(clock_moved(new Date(2026, 11, 14, 10, 1), new Date(2026, 11, 14, 9, 59))).toBe(true);
  });
});
