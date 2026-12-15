// Guardrails on what the healthier features say: no guilt or good/bad words, streaks, weight-loss language or weight
// tracking in the strings people see, and the disclaimer in exactly the Log's ⓘ sheet and Help.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../src");
const files = [
  ...readdirSync(join(root, "health")).map((f) => join(root, "health", f)),
  join(root, "log/LogExtras.tsx"),
  join(root, "log/LogView.tsx"),
  join(root, "log/CalorieLogControls.tsx"),
  join(root, "planner/balancedWeek.ts"),
  join(root, "planner/PlanView.tsx"),
  join(root, "planner/PantryView.tsx"),
  join(root, "explore/ExploreCard.tsx"),
  join(root, "home/TonightCard.tsx"),
  join(root, "settings/HealthSettings.tsx"),
  join(root, "recipes/shelves.ts"),
  join(root, "recipes/recipeNotice.ts"),
  join(root, "app/(tabs)/index.tsx"),
  join(root, "app/(tabs)/explore.tsx"),
];
// The string literals in a file, without its comments.
const strings = (source: string) =>
  [
    ...source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .matchAll(/"([^"\n]*)"|`([^`]*)`/g),
  ].map((m) => m[1] ?? m[2]);

describe("healthier choices copy", () => {
  it("has no guilt, good/bad, streak or weight-loss words", () => {
    const banned =
      /\b(?:guilt\w*|cheat\w*|bad|good for you|unhealthy|junk|sinful|naughty|indulg\w*|streaks?|weight|lose|slim\w*|burn off|spoil\w*|expired?|warning)\b/i;
    for (const file of files)
      for (const s of strings(readFileSync(file, "utf8"))) if (/\s/.test(s) && banned.test(s)) expect.fail(`${file}: "${s}"`);
  });
  it("shows the disclaimer in exactly two places", () => {
    const uses: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && /\{NUTRITION_DISCLAIMER\}/.test(readFileSync(path, "utf8"))) uses.push(entry.name);
      }
    };
    walk(root);
    expect(uses.sort()).toEqual(["SettingsDetails.tsx", "TodaySummary.tsx"]);
  });
});
