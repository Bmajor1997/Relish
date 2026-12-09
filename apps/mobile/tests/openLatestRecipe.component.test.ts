// 2026-12-07 audit F1: opening a dish from Home or Explore awaited its photo and then published the recipe without
// checking it was still the latest open. Tapping First then Second, with First's photo slower, ended on First's recipe
// and pushed the recipe screen twice. Only the latest open may publish now; Back or a change of account cancels it.
import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { CurrentRecipe } from "../src/AppContext";
import { create_recipe_requests } from "../src/recipes/recipeRequests";

type Rendered = { unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  photos: new Map<string, (uri: string) => void>(),
  current: null as unknown,
  requests: null as unknown as ReturnType<typeof import("../src/recipes/recipeRequests").create_recipe_requests>,
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push },
  useFocusEffect: (fn: () => void) => {
    useEffect(fn, [fn]);
  },
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: 3 }) }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: [] } }) }));
// Each dish's photo resolves only when the test says so.
vi.mock("../src/recipes/bundled", async (original) => ({
  ...(await original<typeof import("../src/recipes/bundled")>()),
  bundled_photo_uri: (dish: { id: string }) => new Promise<string>((resolve) => mocks.photos.set(dish.id, resolve)),
}));
// set_current ends earlier requests, as the app's provider does.
const app = {
  api: {},
  get recipe_requests() {
    return mocks.requests;
  },
  set_current: (value: unknown) => {
    mocks.requests.invalidate();
    mocks.current = value;
  },
};
vi.mock("../src/AppContext", () => ({ useApp: () => app }));
const { useOpenWallDish } = await import("../src/recipes/useOpenWallDish");
const { COLLECTION } = await import("../src/recipes/collectionPhotos");

const [first, second] = COLLECTION.filter((d) => d.kind === "meal");
type Open = (dish: { name: string; kind: "meal" | "cocktail" }) => Promise<void>;
let open!: Open;
const keep_open = (value: Open) => {
  open = value;
};
function Probe({ on_open }: { on_open: (value: Open) => void }) {
  const value = useOpenWallDish();
  useEffect(() => on_open(value), [value, on_open]);
  return null;
}
const shown = () => mocks.current as CurrentRecipe & { bundledId?: string };
let tree: Rendered;
beforeEach(async () => {
  mocks.push.mockClear();
  mocks.photos.clear();
  mocks.current = null;
  mocks.requests = create_recipe_requests();
  await act(async () => {
    tree = create(createElement(Probe, { on_open: keep_open }));
  });
});
const finish = async (id: string) => {
  await act(async () => {
    mocks.photos.get(id)!(`file:///${id}.jpg`);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

it("two presses in the same tick open one recipe, including after its ready state invalidates the request token", async () => {
  await act(async () => {
    void open(first);
    void open(second);
  });
  expect(mocks.push).toHaveBeenCalledTimes(1);
  await finish(first.id);
  await act(async () => {
    void open(first);
    void open(second);
  });
  expect(mocks.push).toHaveBeenCalledTimes(1);
  expect(shown().bundledId).toBe(first.id);
  tree.unmount();
});

it("does nothing when the photo arrives after Back", async () => {
  await act(async () => void open(first));
  // Leaving the recipe screen ends its request (recipe.tsx invalidates on blur).
  mocks.requests.invalidate();
  await finish(first.id);
  expect(shown().status).toBe("loading");
  tree.unmount();
});

it("does nothing when the photo arrives after the account changed", async () => {
  await act(async () => void open(first));
  // A new account closes the open recipe (AppContext sets it to null).
  app.set_current(null);
  await finish(first.id);
  expect(mocks.current).toBeNull();
  tree.unmount();
});

it("after Back, the next open pushes the recipe screen again", async () => {
  await act(async () => void open(first));
  await finish(first.id);
  mocks.requests.invalidate();
  tree.unmount();
  await act(async () => {
    tree = create(createElement(Probe, { on_open: keep_open }));
  });
  await act(async () => void open(second));
  await finish(second.id);
  expect(mocks.push).toHaveBeenCalledTimes(2);
  expect(shown().bundledId).toBe(second.id);
  tree.unmount();
});
