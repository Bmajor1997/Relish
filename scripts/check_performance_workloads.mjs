// The workloads of check_performance.mjs. No provider is contacted.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Starts a server of this repository and waits for its first answer. */
async function start(file, port, path, env) {
  const began = performance.now();
  const child = spawn(process.execPath, [file], {
    env: { ...process.env, ...env },
    stdio: "ignore",
  });
  const ended = new Promise((done) => child.once("exit", done));
  for (;;) {
    if (child.exitCode !== null) throw new Error(`${file} did not start`);
    const answer = await fetch(`http://127.0.0.1:${port}${path}`).catch(
      () => null,
    );
    if (answer?.ok) break;
    await new Promise((done) => setTimeout(done, 5));
  }
  const took = performance.now() - began;
  return {
    took,
    stop: () => {
      child.kill();
      return ended;
    },
  };
}
const folder = () => mkdtempSync(join(tmpdir(), "performance-"));
const remove = (path) => rmSync(path, { recursive: true, force: true });
const PORT = 14389;
const recipes = JSON.parse(readFileSync("apps/mobile/src/recipes/collection.json", "utf8"));
const list = Object.values(recipes).flat().filter((r) => Array.isArray(r?.ingredients));
const QUERIES = ["gin", "tea", "chicken lemon", "marg", "creme de", "x"];

export const workloads = [
  {
    name: "The server starts and answers",
    capability: "RELISH-PHOTO-001",
    data: "empty database",
    unit: "ms",
    method: "Start server/main.js and wait for /healthz",
    repeats: 12,
    prepare: async () => {
      const path = folder();
      return {
        once: async () => {
          const server = await start("server/main.js", PORT, "/healthz", {
            PORT: String(PORT), OPENAI_API_KEY: "not-a-key", MM_DEV_ALLOW_UNAUTHENTICATED: "1", MM_AI_USAGE_DB: join(path, "usage.sqlite"),
          });
          await server.stop();
          return server.took;
        },
        close: () => remove(path),
      };
    },
  },
  {
    name: "Explore answers a search",
    capability: "RELISH-EXPLORE-001",
    data: `${list.length.toLocaleString("en-US")} bundled recipes, 6 searches`,
    unit: "ms",
    method: "filter_by_words over the name and ingredients of each recipe, all searches added up",
    repeats: 20,
    warm: 3,
    prepare: async () => {
      if (list.length < 100) throw new Error("The bundled recipes were not found");
      const { filter_by_words } = await import("../apps/mobile/src/recipes/textSearch.ts");
      const text_of = (r) => [r.title ?? r.name, ...r.ingredients.map((i) => i.item)].join(" ");
      return {
        once: () => {
          const began = performance.now();
          for (const query of QUERIES) filter_by_words(list, query, text_of);
          return performance.now() - began;
        },
      };
    },
  },
];
