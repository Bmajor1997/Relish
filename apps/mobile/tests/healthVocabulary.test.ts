// One vocabulary for the healthier-choices features: the retired names never come back in a string people see, and
// every screen takes its names from src/health/copy.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import * as COPY from "../src/health/copy";

const root = join(import.meta.dirname, "../src");
const source_files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return source_files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
// The string literals in a file, without its comments.
const strings = (source: string) =>
  [
    ...source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .matchAll(/"([^"\n]*)"|`([^`]*)`|>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g),
  ].map((m) => m[1] ?? m[2] ?? m[3]);

/** The old names for the same ideas. */
const RETIRED =
  /\b(?:plant-packed|mocktail hour|alcohol-free and mocktails|drinks hour|veggie-forward|vegetable-forward|vegetable-rich)\b/i;

describe("one vocabulary", () => {
  it("never shows a retired name in apps/mobile/src", () => {
    const found: string[] = [];
    for (const file of source_files(root))
      for (const s of strings(readFileSync(file, "utf8"))) if (RETIRED.test(s)) found.push(`${relative(root, file)}: "${s}"`);
    expect(found).toEqual([]);
  });
  it("finds a retired name when one is there (the scan itself works)", () => {
    expect(strings('const a = "Mocktail hour";').some((s) => RETIRED.test(s))).toBe(true);
    expect(strings("<Text>Plant-packed meals</Text>").some((s) => RETIRED.test(s))).toBe(true);
    expect(strings("`This week: ${n} vegetable-rich dinners`").some((s) => RETIRED.test(s))).toBe(true);
    expect(strings("// Plant-packed, in a comment").some((s) => RETIRED.test(s))).toBe(false);
  });
  it("names the rows and badges once, in copy.ts", () => {
    expect(COPY.ROW_TITLES["alcohol-free"]).toBe("Alcohol-free drinks");
    expect(COPY.ROW_TITLES["more-drinks"]).toBe("More drinks");
    expect(COPY.ROW_TITLES["dry-january"]).toBe("Dry January");
    expect(COPY.ROW_TITLES["healthy-choices"]).toBe("Healthy choices");
    expect(COPY.HEALTHY_CHOICE).toBe("Healthy choice");
    expect(COPY.VEGGIE_PACKED).toBe("Veggie-packed");
    const titles = Object.values(COPY.ROW_TITLES);
    expect(new Set(titles).size).toBe(titles.length);
  });
  it("keeps the row titles out of other files, so a rename happens in one place", () => {
    const titles = ["Alcohol-free drinks", "Healthy choices", "More drinks", "Classic drinks", "Fiber-rich meals", "Low-sugar drinks"];
    const found: string[] = [];
    for (const file of source_files(root)) {
      if (file.endsWith(join("health", "copy.ts"))) continue;
      for (const s of strings(readFileSync(file, "utf8"))) if (titles.includes(s)) found.push(`${relative(root, file)}: "${s}"`);
    }
    expect(found).toEqual([]);
  });
});
