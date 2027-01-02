// The switch Relish draws itself ("Use my pantry"): every state can be seen, and a screen reader hears it.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import { palette_for, type Palette } from "../src/ui/palette";

type Node = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (node: Node) => boolean) => Node[];
};
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => { root: Node };
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const look = vi.hoisted(() => ({ colors: {} as Palette }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: look.colors, type: {} }),
  useThemedStyles: (make: (colors: object) => unknown) => make(look.colors),
}));
const { Toggle } = await import("../src/ui/Toggle");

const light_of = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [light_of(a), light_of(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
const style_of = (node: Node) => {
  const style =
    typeof node.props.style === "function" ? (node.props.style as (s: object) => unknown)({ pressed: false }) : node.props.style;
  return Object.assign({}, ...[style].flat(3).filter(Boolean)) as Record<string, string | number>;
};
async function draw(value: boolean, disabled = false) {
  const change = vi.fn();
  let tree: { root: Node } | undefined;
  await act(async () => {
    tree = create(createElement(Toggle, { label: "Use my pantry", value, disabled, on_change: change }));
  });
  const { root } = tree!;
  const by_id = (id: string) => root.findAll((node) => node.props.testID === id && typeof node.type === "string")[0];
  return {
    change,
    by_id,
    row: root.findAll((node) => node.type === "Pressable")[0],
    ticks: () => root.findAll((n) => n.type === "Icon"),
  };
}

it("shows its off track against the page in the dark and in the light, and looks different on, off, disabled and focused", async () => {
  for (const scheme of ["dark", "light"] as const) {
    look.colors = palette_for(scheme);
    const { background } = look.colors;
    const off = await draw(false);
    const track = style_of(off.by_id("toggle-track"));
    expect(contrast(String(track.borderColor), background), scheme).toBeGreaterThanOrEqual(3);
    expect(track.borderWidth).toBe(2);
    expect(off.ticks()).toHaveLength(0);
    const on = await draw(true);
    expect(contrast(String(style_of(on.by_id("toggle-track")).backgroundColor), background), scheme).toBeGreaterThanOrEqual(3);
    // Told by more than its colour: the dot moves to the other side and has a tick.
    expect(style_of(on.by_id("toggle-track")).alignItems).not.toBe(track.alignItems);
    expect(on.ticks()).toHaveLength(1);
    expect(style_of((await draw(false, true)).row).opacity).toBeLessThan(1);
    expect(style_of(off.by_id("toggle-ring")).borderColor).toBe("transparent");
    await act(async () => (off.row.props.onFocus as () => void)());
    expect(style_of(off.by_id("toggle-ring")).borderColor).toBe(look.colors.text);
  }
});

it("is a switch to a screen reader, with its name and whether it is on, and changes by a tap on the whole row", async () => {
  const off = await draw(false);
  expect(off.row.props).toMatchObject({
    accessibilityRole: "switch",
    accessibilityLabel: "Use my pantry",
    accessibilityState: { checked: false, disabled: false },
  });
  await act(async () => (off.row.props.onPress as () => void)());
  expect(off.change).toHaveBeenCalledWith(true);
  expect((await draw(true)).row.props.accessibilityState).toEqual({ checked: true, disabled: false });
  expect((await draw(true, true)).row.props).toMatchObject({ disabled: true, accessibilityState: { checked: true, disabled: true } });
});
