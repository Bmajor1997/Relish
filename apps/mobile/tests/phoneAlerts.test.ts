// Relish sets alerts on the phone only, so none of expo-notifications' push code may load: it runs by itself on opening,
// and its error covered every screen of an iPhone build without keychain rights.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

const MODULES = join(__dirname, "../node_modules");
const files_of = (path: string) =>
  ["", ".js", ".native.js", ".android.js", ".ios.js", "/index.js"]
    .map((end) => path + end)
    .filter((file) => existsSync(file) && statSync(file).isFile());
const imports_of = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((found) => found[1]);

it("loads only what sets an alert on the phone, never the code for push messages", () => {
  const seen = new Set<string>();
  const waiting = imports_of(join(__dirname, "../src/cook/phoneAlerts.ts")).flatMap((name) => {
    expect(name).toMatch(/^expo-notifications\/build\//);
    const files = files_of(join(MODULES, name));
    expect(files, name).not.toHaveLength(0);
    return files;
  });
  while (waiting.length) {
    const file = waiting.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const name of imports_of(file)) if (name.startsWith(".")) waiting.push(...files_of(join(dirname(file), name)));
  }
  expect(seen.size).toBeGreaterThan(8);
  expect([...seen].filter((file) => /PushToken|ServerRegistration|build\/index\.js/.test(file))).toEqual([]);
  // No other file of the app reaches the package's main entry.
  const sources = readdirSync(join(__dirname, "../src"), { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file));
  expect(sources.filter((file) => imports_of(join(__dirname, "../src", file)).includes("expo-notifications"))).toEqual([]);
});
