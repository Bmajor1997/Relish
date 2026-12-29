import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build_policy } from "../server/build_policy.js";
import { fetch_offer, next_offer, update_offer, reminder_due } from "../apps/mobile/src/buildPolicy.ts";

test("updates are numeric, confirmed, optional at minimum and fail open", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "builds-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "policy");
  assert.equal(update_offer(null, "android", "9"), null);
  assert.deepEqual(build_policy(file), {});
  writeFileSync(file, "{", {mode: 0o600});
  assert.deepEqual(build_policy(file), {});
  const android = { minimum: 10, recommended: 11, confirmed_public: 11 };
  writeFileSync(file, JSON.stringify({ android, ios: {...android, apple_id:"123456789"} }));
  const settings = build_policy(file);
  assert.equal(update_offer(settings, "android", "9").required, true);
  assert.equal(update_offer(settings, "ios", "10").required, false);
  assert.equal(update_offer(settings, "android", "11"), null);
  assert.equal(update_offer(settings, "android", "9beta"), null);
  assert.equal(reminder_due("100", 101), false);
  assert.equal(reminder_due("100", 100 + 7*86400000), true);
  writeFileSync(file, JSON.stringify({ android: {...android, confirmed_public: 9} }));
  assert.deepEqual(build_policy(file), {});
});

test("offline, unavailable or malformed responses never require an update", async () => {
  for (const request of [
    async () => { throw new Error("offline"); },
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => { throw new Error("invalid JSON"); } }),
  ]) {
    assert.equal(await fetch_offer("https://example.invalid", "android", "9", undefined, request), undefined);
  }
});

test("a failed check keeps a reminder already on screen but never a required update", () => {
  const optional = { required: false, store: "s", version: 11 }, required = { ...optional, required: true };
  assert.equal(next_offer(optional, undefined), optional);
  assert.equal(next_offer(required, undefined), null);
  assert.equal(next_offer(null, undefined), null);
  assert.equal(next_offer(optional, { ...optional }), optional);
  assert.equal(next_offer(optional, null), null);
  assert.deepEqual(next_offer(optional, required), required);
});
