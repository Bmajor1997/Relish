import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { create_usage_store } from "../server/usage_store.js";

test("initialization preserves existing recipe data and saved sync survives restarts", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "relish-db-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "ledger.sqlite");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE dish_recipes (key TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
    recipe_json TEXT NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO dish_recipes VALUES ('soup', 'meal', 'Soup', '{"title":"Soup"}', '2026-01-01');`);
  old.close();
  let store = create_usage_store({}, { path });
  assert.deepEqual(store.get_recipe("soup"), { title: "Soup" });
  store.saved_sync.put("alice", { base_version: 0, items: [], removed: [] });
  store.close();
  store = create_usage_store({}, { path });
  t.after(() => store.close());
  assert.deepEqual(store.get_recipe("soup"), { title: "Soup" });
  assert.deepEqual(store.saved_sync.get("alice"), { version: 1, items: [], removed: [] });
  assert.throws(() => store.saved_sync.put("alice", { base_version: 0, items: [], removed: [] }), { status: 409 });
  assert.equal(store.saved_sync.get("alice").version, 1);
});
