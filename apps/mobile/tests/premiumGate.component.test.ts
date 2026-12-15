// A Premium screen opened directly (a link, the back stack, or after Premium ended) asks the server before showing
// anything: Premium sees the screen, a free account gets the paywall and is told its data is kept, and a failed check
// never opens the screen.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Rendered = { toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  allowance: vi.fn(),
  push: vi.fn(),
  refresh_allowance: vi.fn(),
  photos_left: undefined as number | null | undefined,
  can_go_back: () => true,
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (fn: () => () => void) => useEffect(fn, [fn]),
    router: { push: mocks.push, back: vi.fn(), canGoBack: mocks.can_go_back },
  };
});
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ api: { allowance: mocks.allowance } }) }));
vi.mock("../src/camera/CameraProvider", () => ({
  useCamera: () => ({ photosLeft: mocks.photos_left, refresh_allowance: mocks.refresh_allowance }),
}));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
}));
const { PremiumGate } = await import("../src/paywall/PremiumGate");

let tree: Rendered | undefined;
const render = async () => {
  await act(async () => {
    tree = create(
      createElement(
        PremiumGate,
        { reason: "planner", kept: "Your meal plan stays on this phone." },
        createElement("Text", null, "THE PLANNER"),
      ),
    );
  });
  return JSON.stringify(tree!.toJSON());
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.photos_left = undefined;
});
afterEach(async () => {
  await act(async () => tree?.unmount());
});

it("shows the screen to Premium, as the server says", async () => {
  mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
  expect(await render()).toContain("THE PLANNER");
  expect(mocks.push).not.toHaveBeenCalled();
});

it("opens the paywall for a free account, once, and keeps the screen closed", async () => {
  mocks.allowance.mockResolvedValue({ premium: false, free_photos_left: 2, free_photos_total: 3 });
  const shown = await render();
  expect(shown).not.toContain("THE PLANNER");
  expect(shown).toContain("Your meal plan stays on this phone.");
  expect(mocks.push).toHaveBeenCalledTimes(1);
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "planner" } });
});

it("never opens the screen when the plan can't be checked", async () => {
  mocks.allowance.mockRejectedValue(new Error("offline"));
  const shown = await render();
  expect(shown).not.toContain("THE PLANNER");
  expect(shown).toContain("Couldn't check your Premium status. Check your connection and try again.");
  expect(mocks.push).not.toHaveBeenCalled();
});

it("doesn't trust a stale free count alone: Premium is still asked for, and a lapsed plan is closed", async () => {
  mocks.photos_left = null; // the phone last saw Premium
  mocks.allowance.mockResolvedValue({ premium: false, free_photos_left: 0, free_photos_total: 3 });
  const shown = await render();
  expect(shown).not.toContain("THE PLANNER");
  expect(mocks.allowance).toHaveBeenCalled();
});

it("says it's checking, and gives up after 8 seconds when the server never answers", async () => {
  vi.useFakeTimers();
  try {
    mocks.allowance.mockReturnValue(new Promise(() => {}));
    const checking = await render();
    expect(checking).toContain("Checking your Premium status…");
    expect(checking).not.toContain("Couldn't check");
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    const shown = JSON.stringify(tree!.toJSON());
    expect(shown).toContain("Couldn't check your Premium status. Check your connection and try again.");
    expect(shown).not.toContain("THE PLANNER");
  } finally {
    vi.useRealTimers();
  }
});
