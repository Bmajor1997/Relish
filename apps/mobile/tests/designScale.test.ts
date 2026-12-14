// One type scale and one spacing grid, so screens line up with each other. Sign-in, onboarding, the start screen and
// the paywall keep their own tuned layouts, and the segmented tabs keep labels that fit their fixed widths.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");
// The Weekly Wrap's story slides (home/wrap/) are full-screen posters with their own hero type, like the paywall.
const EXCLUDE = [
  "app/sign-in.tsx",
  "onboarding/",
  "paywall/",
  "ui/StartScreen.tsx",
  "ui/SignInWall.tsx",
  "ui/SegmentedTabs.tsx",
  "home/wrap/",
];
/** Label, small, body, big number, heading, title, display, hero numbers. */
const TYPE_SCALE = [12, 14, 16, 18, 20, 24, 28, 32];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".tsx") ? [path] : [];
  });
}
const checked = files(SRC)
  .map((path) => ({ rel: relative(SRC, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") }))
  .filter((file) => !EXCLUDE.some((part) => file.rel.includes(part)));

describe("the design scale", () => {
  it("uses only the app's text sizes", () => {
    const off = checked.flatMap((file) =>
      [...file.text.matchAll(/fontSize: (\d+)\b/g)].filter((m) => !TYPE_SCALE.includes(Number(m[1]))).map((m) => `${file.rel}: ${m[0]}`),
    );
    expect(off).toEqual([]);
  });
  it("puts padding, margins and gaps on a 4-point grid (2 for hairline nudges)", () => {
    const off = checked.flatMap((file) =>
      [...file.text.matchAll(/\b(?:(?:padding|margin)(?:Top|Bottom|Left|Right|Vertical|Horizontal)?|gap|rowGap|columnGap): (\d+)\b/g)]
        .filter((m) => Number(m[1]) !== 2 && Number(m[1]) % 4 !== 0)
        .map((m) => `${file.rel}: ${m[0]}`),
    );
    expect(off).toEqual([]);
  });
});

it("keeps section headings in sentence case instead of all caps", () => {
  const off = checked.flatMap((file) =>
    [...file.text.matchAll(/<Text\b[^>]*accessibilityRole="header"[^>]*>\s*([A-Z][A-Z &?]+)\s*<\/Text>/g)].map(
      (m) => `${file.rel}: ${m[1].trim()}`,
    ),
  );
  const groups = checked.flatMap((file) =>
    [...file.text.matchAll(/<Group\s+title="([A-Z][A-Z &?]+)"/g)].map((m) => `${file.rel}: ${m[1]}`),
  );
  expect([...off, ...groups]).toEqual([]);
});
