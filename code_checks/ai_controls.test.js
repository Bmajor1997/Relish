// The owner's controls over paid AI: the switch, the daily spending limit and its warnings.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { create_usage_store } from "../server/usage_store.js";

const rates = { input: 1, cached: 1, cache_write: 1, output: 1 };
// 1,000,000 tokens at $1 per million: each call holds one dollar until it settles.
const call = (user_id = "a") => ({ user_id, feature: "recipe", model: "test", input_bound: 500_000, output_bound: 500_000, rates, premium: true });
const open_env = { MM_AI_USER_MONTHLY_BUDGET_USD: "1000", MM_AI_MONTHLY_BUDGET_USD: "1000", MM_AI_USER_CONCURRENCY: "100", MM_AI_USER_RATE_LIMIT: "100" };
const paused = (error) => error.code === "AI_PAUSED" && error.status === 429;

test("the switch stops new AI calls at once, survives a restart and can be turned back on", () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-switch-"));
  const path = join(dir, "usage.sqlite");
  let store = create_usage_store(open_env, { path });
  try {
    const running = store.reserve(call());
    store.controls.set_on(false);
    assert.throws(() => store.reserve(call()), paused);
    // A call that had already started still settles.
    store.finish(running, { status: "unknown", rejected: true });
    assert.equal(store.controls.status(100).spent_today, 0);
    store.close();
    store = create_usage_store(open_env, { path });
    assert.equal(store.controls.status(100).on, false);
    assert.throws(() => store.reserve(call()), paused);
    // A damaged setting stops spending instead of allowing it.
    const db = new DatabaseSync(path);
    db.exec("UPDATE ai_controls SET value='?' WHERE name='switch'");
    db.close();
    assert.throws(() => store.reserve(call()), paused);
    store.controls.set_on(true);
    assert.ok(store.reserve(call()));
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("everyone shares the daily limit, which warns at each step once and starts again the next day", () => {
  let time = new Date("2026-12-10T10:00:00.000Z");
  const warnings = [];
  const store = create_usage_store({ ...open_env, MM_AI_DAILY_BUDGET_USD: "5" }, { now: () => time, log: { warn: (line) => warnings.push(line) } });
  try {
    for (const user of ["a", "b", "c", "d", "e"]) store.reserve(call(user));
    assert.throws(() => store.reserve(call("f")), paused);
    assert.throws(() => store.reserve(call("g")), paused);
    assert.deepEqual(warnings.map((line) => /reached (\d+)%/.exec(line)[1]), ["50", "80", "100"]);
    assert.equal(store.controls.status(1000).spent_today, 5);
    time = new Date("2026-12-11T00:00:00.000Z");
    assert.ok(store.reserve(call("f")));
    assert.equal(store.controls.status(1000).spent_today, 1);
  } finally { store.close(); }
});

test("a limit that refuses a call warns the owner even when spending had not reached it", () => {
  const warnings = [];
  const store = create_usage_store({ ...open_env, MM_AI_DAILY_BUDGET_USD: "0.4" }, { log: { warn: (line) => warnings.push(line) } });
  try {
    assert.throws(() => store.reserve(call()), paused);
    assert.match(warnings.join(), /reached 100%/);
    assert.equal(store.records().length, 0);
  } finally { store.close(); }
});

test("the limit is $10 a day unless the server sets another, and an invalid one refuses to start", () => {
  const store = create_usage_store(open_env, { log: { warn() {} } });
  try {
    assert.equal(store.controls.status(100).daily_budget, 10);
    for (let i = 0; i < 10; i++) assert.ok(store.reserve(call()));
    assert.throws(() => store.reserve(call()), paused);
  } finally { store.close(); }
  const other = create_usage_store({ MM_AI_DAILY_BUDGET_USD: "25" });
  assert.equal(other.controls.status(100).daily_budget, 25);
  other.close();
  assert.throws(() => create_usage_store({ MM_AI_DAILY_BUDGET_USD: "-1" }), /nonnegative/);
});

test("raising the limit the same day starts its warnings again, and a failed warning never blocks a call", () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-limit-"));
  const path = join(dir, "usage.sqlite");
  const warnings = [];
  const time = new Date("2026-12-10T10:00:00.000Z");
  const open = (limit, log = { warn: (line) => warnings.push(line) }) =>
    create_usage_store({ ...open_env, MM_AI_DAILY_BUDGET_USD: limit }, { path, now: () => time, log });
  let store = open("1");
  try {
    store.reserve(call());
    assert.match(warnings.at(-1), /100% of today's \$1\.00/);
    store.close();
    store = open("4");
    store.reserve(call());
    assert.match(warnings.at(-1), /50% of today's \$4\.00/);
    store.close();
    store = open("5", { warn: () => { throw new Error("log is full"); } });
    assert.ok(store.reserve(call()));
    assert.ok(store.reserve(call()));
    assert.ok(store.reserve(call()));
    assert.throws(() => store.reserve(call()), paused);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
