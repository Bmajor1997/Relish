// Evaluate saved model replies against a small, reviewed set of catalog photographs.
// This script never sends images or calls an API. It does not measure model accuracy unless supplied real replies.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { validate_identification } from "../server/recipe_ai.js";

export const CASES = [
  { id: "margarita", kind: "cocktail", accepted: ["margarita"] },
  { id: "shakshuka", kind: "meal", accepted: ["shakshuka", "shakshouka"] },
  { id: "greek-salad", kind: "meal", accepted: ["greek salad", "horiatiki"] },
];

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function score_outputs(outputs, cases = CASES) {
  if (!Array.isArray(outputs) || outputs.length !== cases.length) throw new Error("Provide exactly one reply for each case.");
  const case_ids = new Set(cases.map((item) => item.id));
  const seen = new Set();
  const scores = [];
  for (const item of outputs) {
    if (!item || !case_ids.has(item.id) || seen.has(item.id)) throw new Error("Unknown or repeated case ID.");
    seen.add(item.id);
    const example = cases.find((candidate) => candidate.id === item.id);
    let reply;
    try { reply = validate_identification(item.reply); } catch { scores.push({ id: item.id, valid: false, kind: false, top_one: false, top_three: false }); continue; }
    const names = reply.guesses.map((guess) => normalize(guess.name));
    const matches = (name) => example.accepted.some((alias) => (` ${name} `).includes(` ${normalize(alias)} `));
    scores.push({ id: item.id, valid: true, kind: reply.kind === example.kind,
      top_one: names.length > 0 && matches(names[0]), top_three: names.some(matches) });
  }
  return scores;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error("Usage: node scripts/evaluate_identification_offline.js replies.json");
    const scores = score_outputs(JSON.parse(readFileSync(process.argv[2], "utf8")));
    for (const row of scores) console.log(`${row.id}: valid=${row.valid} kind=${row.kind} top1=${row.top_one} top3=${row.top_three}`);
    console.log(`Top-1 ${scores.filter((row) => row.top_one).length}/${scores.length}; top-3 ${scores.filter((row) => row.top_three).length}/${scores.length}.`);
    if (scores.some((row) => !row.valid || !row.kind || !row.top_three)) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
