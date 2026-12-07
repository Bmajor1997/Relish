import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { create_usage_store } from "../server/usage_store.js";

test("initialization preserves existing recipe data and saved sync survives restarts", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "relish-db-"));
  const path = join(dir, "ledger.sqlite");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE dish_recipes (key TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
    recipe_json TEXT NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO dish_recipes VALUES ('soup', 'meal', 'Soup', '{"title":"Soup"}', '2026-01-01');`);
  old.close();
  let store = create_usage_store({}, { path });
  // Windows cannot remove an open SQLite file. Close the latest handle before removing the directory.
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.deepEqual(store.get_recipe("soup"), { title: "Soup" });
  store.saved_sync.put("alice", { base_version: 0, items: [], removed: [] });
  store.close();
  store = create_usage_store({}, { path });
  assert.deepEqual(store.get_recipe("soup"), { title: "Soup" });
  assert.deepEqual(store.saved_sync.get("alice"), { version: 1, items: [], removed: [] });
  assert.throws(() => store.saved_sync.put("alice", { base_version: 0, items: [], removed: [] }), { status: 409 });
  assert.equal(store.saved_sync.get("alice").version, 1);
});

test("the historical ledger schema upgrades without losing photos or usage", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "relish-old-db-"));
  const path = join(dir, "ledger.sqlite");
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL("./fixtures/usage-store-df510e8.sql", import.meta.url), "utf8"));
  db.exec(`INSERT INTO dish_images VALUES ('soup','meal','Soup','ready','2026-01-01','2026-01-01');
    INSERT INTO ai_usage (request_id,user_id,feature,model,started_at,status,reserved_tokens,reserved_cost,
      estimated_cost_usd,pricing_json,free_photo,photo_counted)
      VALUES ('r1','alice','identify','gpt-6-luna','2026-01-01','completed',0,0,0,'{}',1,1);`);
  db.close();
  const store = create_usage_store({}, { path });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(store.get_image("soup").status, "ready");
  assert.equal(store.records()[0].request_id, "r1");
  assert.equal(store.free_photos_left("alice"), 2);
  assert.deepEqual(store.saved_sync.get("alice"), { version: 0, items: [], removed: [] });
});

test("saved recipes and removal records survive opening an older sync database", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "relish-old-sync-"));
  const path = join(dir, "ledger.sqlite");
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL("./fixtures/saved-sync-1ffc092.sql", import.meta.url), "utf8"));
  const items = [{ id: "soup", title: "Soup" }];
  const removed = [{ key: "old", at: "2026-01-01T00:00:00.000Z" }];
  db.prepare("INSERT INTO saved_sync VALUES (?,?,?,?,?)").run("alice", 7, JSON.stringify(items), JSON.stringify(removed), "2026-01-01");
  db.close();
  const store = create_usage_store({}, { path });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.deepEqual(store.saved_sync.get("alice"), { version: 7, items, removed });
  assert.throws(() => store.saved_sync.put("alice", { base_version: 6, items: [], removed: [] }), { status: 409 });
  assert.deepEqual(store.saved_sync.get("alice"), { version: 7, items, removed });
});
