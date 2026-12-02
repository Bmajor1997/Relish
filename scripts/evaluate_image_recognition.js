// Small opt-in smoke evaluation. Ordinary CI only tests the scorer with fake replies.
// The three catalog images were inspected for their expected labels; real camera photos are still needed.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { call_openai } from "../server/openai_gateway.js";
import { identify_payload, validate_identification } from "../server/recipe_ai.js";
import { create_usage_store } from "../server/usage_store.js";

export const CASES = [
  { id: "margarita", kind: "cocktail", accepted: ["margarita"] },
  { id: "shakshuka", kind: "meal", accepted: ["shakshuka", "shakshouka"] },
  { id: "greek-salad", kind: "meal", accepted: ["greek salad", "horiatiki"] },
];

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function score_case(example, reply) {
  const result = validate_identification(reply);
  const names = result.guesses.map((guess) => normalize(guess.name));
  const matches = (name) => example.accepted.some((word) => (` ${name} `).includes(` ${normalize(word)} `));
  return { kind: result.kind === example.kind, top_one: names.length > 0 && matches(names[0]), top_three: names.some(matches) };
}

export async function evaluate_cases(infer, cases = CASES) {
  const results = [];
  for (const example of cases) {
    const bytes = readFileSync(new URL(`../apps/mobile/assets/collection/${example.id}.jpg`, import.meta.url));
    const reply = await infer(`data:image/jpeg;base64,${bytes.toString("base64")}`);
    results.push({ id: example.id, ...score_case(example, reply) });
  }
  return results;
}

async function run_live() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is required for the opt-in live evaluation");
  // Use the same model, pricing and reservation logic as the application. No retry; stop on the first error.
  const env = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, MM_AI_MONTHLY_BUDGET_USD: "0.03", MM_AI_USER_MONTHLY_BUDGET_USD: "0.03" };
  const store = create_usage_store(env);
  try {
    const results = await evaluate_cases(async (image) => {
      const response = await call_openai({ fetch_impl: fetch, store, env, user_id: "image-evaluation", feature: "identify",
        premium: true, payload: identify_payload(image) });
      return JSON.parse(response.text);
    });
    for (const result of results) console.log(`${result.id}: kind=${result.kind} top1=${result.top_one} top3=${result.top_three}`);
    const total = results.length;
    console.log(`Top-1: ${results.filter((r) => r.top_one).length}/${total}; top-3: ${results.filter((r) => r.top_three).length}/${total}`);
    const spent = store.records().reduce((sum, row) => sum + row.estimated_cost_usd, 0);
    console.log(`Estimated charge using app pricing: $${spent.toFixed(4)}; not a provider invoice.`);
    if (results.some((r) => !r.kind) || results.filter((r) => r.top_three).length < 2) process.exitCode = 1;
  } finally { store.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== "--run-live") {
    console.error("Live API calls cost money. Pass --run-live explicitly to run this evaluation.");
    process.exitCode = 1;
  } else {
    run_live().catch((error) => { console.error(`Evaluation stopped: ${error.name}`); process.exitCode = 1; });
  }
}
