import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { CASES, score_outputs } from "../scripts/evaluate_identification_offline.js";

const reply = (kind, name, confidence = "high") => ({ kind, guesses: [{ name, confidence }] });
const sample = () => [
  { id: "margarita", reply: reply("cocktail", "Classic Margarita") },
  { id: "shakshuka", reply: reply("meal", "Shakshouka") },
  { id: "greek-salad", reply: { kind: "meal", guesses: [{ name: "garden salad", confidence: "medium" }, { name: "Greek Salad", confidence: "low" }] } },
];

test("offline scorer checks correct kind and answer rank without a model call", () => {
  const scores = score_outputs(sample());
  assert.deepEqual(scores.map((s) => s.top_one), [true, true, false]);
  assert.ok(scores.every((s) => s.valid && s.kind && s.top_three));
  for (const example of CASES) assert.ok(existsSync(new URL(`../apps/mobile/assets/collection/${example.id}.jpg`, import.meta.url)));
});

test("offline scorer detects invalid replies, wrong classifications and missing or repeated cases", () => {
  const inputs = sample();
  inputs[0].reply = reply("meal", "Margarita");
  inputs[1].reply = reply("meal", "Shakshuka", "certain");
  const scores = score_outputs(inputs);
  assert.equal(scores[0].kind, false);
  assert.equal(scores[1].valid, false);
  assert.throws(() => score_outputs(inputs.slice(1)), /exactly one/);
  inputs[2].id = "margarita";
  assert.throws(() => score_outputs(inputs), /repeated/);
});
