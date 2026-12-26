// Premium tools: nutrition estimates, "What can I make?" from a pantry photo, and Saved kept with the account.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { create_app } from "../server/app.js";
import { PremiumVerificationError } from "../server/premium_access.js";
import { create_usage_store } from "../server/usage_store.js";

const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]).toString("base64")}`;
const NUTRITION = { calories: 412.4, protein_g: 31.26, carbs_g: 40, fat_g: 14.04, fiber_g: 3, sugar_g: 6, sodium_mg: 780.6, confidence: "medium", note: "Assumes 1 tbsp oil." };
const PANTRY = {
  kind: "food",
  ingredients: ["eggs", "baby spinach", "cheddar"],
  ideas: [
    { name: "Spinach Frittata", kind: "meal", uses: ["eggs", "baby spinach", "cheddar"], missing: [] },
    { name: "Cheese Omelette", kind: "meal", uses: ["eggs", "cheddar"], missing: ["chives"] },
  ],
};
const RECIPE = { title: "Chicken rice bowl", servings: 2, ingredients: [{ amount: "1", unit: "lb", item: "chicken breast" }, { amount: "1", unit: "cup", item: "rice" }] };

async function start({ reply, premium = async () => true } = {}) {
  const store = create_usage_store({});
  const calls = [];
  const fetch_impl = async (url, options) => {
    calls.push(JSON.parse(options.body));
    const body = typeof reply === "function" ? reply(calls.length) : reply;
    return {
      ok: true, status: 200, headers: { get: () => "req_test" },
      json: async () => ({ status: "completed", usage: { input_tokens: 500, output_tokens: 100, total_tokens: 600 },
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: typeof body === "string" ? body : JSON.stringify(body) }] }] }),
    };
  };
  const authorize = async (request) => {
    const m = /^Bearer (\S+)$/.exec(request.headers.authorization || "");
    return m ? { uid: m[1], auth_time: Math.floor(Date.now() / 1000) } : false;
  };
  const handle = create_app({ env: { OPENAI_API_KEY: "sk-test-key" }, store, authorize, premium, fetch_impl, log: { warn() {} } });
  const server = createServer(handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { user = "alice", body } = {}) => fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${user}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, json: await r.json() }));
  return { call, calls, store, close: () => new Promise((r) => server.close(r)) };
}

test("a free account is sent to Premium before any AI request, for nutrition, pantry ideas and saving to sync", async (t) => {
  const s = await start({ reply: NUTRITION, premium: async () => false }); t.after(s.close);
  for (const [path, body] of [["/api/nutrition", RECIPE], ["/api/pantry", { image: JPEG }], ["/api/saved-sync", { base_version: 0, items: [], removed: [] }]]) {
    const r = await s.call(path, { body });
    assert.equal(r.status, 402, path);
    assert.equal(r.json.code, "PREMIUM_TOOLS", path);
  }
  assert.equal(s.calls.length, 0);
  assert.equal(s.store.records().length, 0, "nothing reserved");
});

test("Premium that can't be checked is a 503, not a free pass", async (t) => {
  const s = await start({ reply: NUTRITION, premium: async () => { throw new PremiumVerificationError(); } }); t.after(s.close);
  assert.equal((await s.call("/api/nutrition", { body: RECIPE })).status, 503);
  assert.equal(s.calls.length, 0);
});

test("nutrition is estimated per serving, rounded, made once for the same recipe, and treats the recipe as data", async (t) => {
  const s = await start({ reply: NUTRITION }); t.after(s.close);
  const first = await s.call("/api/nutrition", { body: RECIPE });
  assert.equal(first.status, 200);
  assert.deepEqual(first.json.nutrition, { calories: 412, protein_g: 31.3, carbs_g: 40, fat_g: 14, fiber_g: 3, sugar_g: 6, sodium_mg: 781, confidence: "medium", note: "Assumes 1 tbsp oil." });
  assert.match(s.calls[0].input[0].content[0].text, /^Recipe \(data\): /);
  assert.match(s.calls[0].instructions, /ONE serving/);
  const again = await s.call("/api/nutrition", { user: "bob", body: RECIPE });
  assert.deepEqual(again.json.nutrition, first.json.nutrition);
  assert.equal(s.calls.length, 1, "the same recipe is estimated once");
  const records = s.store.records();
  assert.equal(records[0].feature, "nutrition");
  assert.equal(records[0].free_photo, 0, "never uses a free photo");
});

test("nutrition refuses a bad request and an impossible reply", async (t) => {
  const s = await start({ reply: { ...NUTRITION, calories: -5 } }); t.after(s.close);
  assert.equal((await s.call("/api/nutrition", { body: { title: "x", servings: 0, ingredients: [] } })).status, 400);
  assert.equal(s.calls.length, 0);
  assert.equal((await s.call("/api/nutrition", { body: RECIPE })).status, 502);
});

test("pantry ideas return names only, and a photo with no food says so", async (t) => {
  const s = await start({ reply: (n) => (n === 1 ? PANTRY : { kind: "not_food", ingredients: ["x"], ideas: [] }) }); t.after(s.close);
  const r = await s.call("/api/pantry", { body: { image: JPEG } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.ingredients, ["eggs", "baby spinach", "cheddar"]);
  assert.equal(r.json.ideas.length, 2);
  assert.deepEqual(Object.keys(r.json.ideas[0]).sort(), ["kind", "missing", "name", "uses"]);
  assert.equal(r.json.recipe, undefined, "no recipe until the person opens one");
  assert.match(s.calls[0].instructions, /Never write a recipe/);
  const none = await s.call("/api/pantry", { body: { image: JPEG } });
  assert.deepEqual(none.json, { kind: "not_food", reason: "not_food", ingredients: [], ideas: [] });
  assert.equal((await s.call("/api/pantry", { body: { image: "data:text/plain;base64,aGk=" } })).status, 400);
  assert.equal(s.store.records().filter((r) => r.feature === "pantry").length, 2);
});

const CARD = {
  kind: "recipe",
  dish_kind: "meal",
  recipe: {
    title: "Grandma's Peanut Cookies", description: "", servings: 24, prep_minutes: 15, cook_minutes: 10,
    ingredients: [{ amount: "1", unit: "cup", item: "peanut butter" }, { amount: "1", unit: "", item: "egg" }, { amount: "1", unit: "cup", item: "sugar" }],
    steps: ["Mix everything.", "Bake at 350°F for 10 minutes."], allergens: [], cocktail: { glass: "x", garnish: "", alcoholic: true, non_alcoholic_version: null }, note: "",
  },
};

test("a recipe card is copied into a checked recipe with its allergens, and a photo with no recipe says so", async (t) => {
  const s = await start({ reply: (n) => (n === 1 ? CARD : n === 2 ? { kind: "unusable", dish_kind: "meal", recipe: null } : { kind: "recipe", dish_kind: "meal", recipe: { ...CARD.recipe, steps: [] } }) });
  t.after(s.close);
  const r = await s.call("/api/recipe-card", { body: { image: JPEG } });
  assert.equal(r.status, 200);
  assert.equal(r.json.kind, "recipe");
  assert.equal(r.json.dish_kind, "meal");
  assert.equal(r.json.recipe.title, "Grandma's Peanut Cookies");
  assert.deepEqual(r.json.recipe.allergens, ["eggs", "peanuts"], "found from the ingredients even when the reply listed none");
  assert.equal(r.json.recipe.cocktail, null, "a meal never keeps drink details");
  assert.match(s.calls[0].instructions, /Keep the cook's own amounts/);
  assert.equal(s.calls[0].input[0].content[1].detail, "high");
  assert.deepEqual((await s.call("/api/recipe-card", { body: { image: JPEG } })).json, { kind: "not_recipe", reason: "unusable", free_photos_left: null });
  assert.equal((await s.call("/api/recipe-card", { body: { image: JPEG } })).status, 502, "a recipe with no steps is refused");
  assert.equal((await s.call("/api/recipe-card", { body: { image: "data:text/plain;base64,aGk=" } })).status, 400);
  assert.equal(s.store.records().filter((x) => x.feature === "recipe_card").length, 3);
});

test("on the free plan a recipe card uses one of the free photos, given back when there's no recipe, and never adds diet versions", async (t) => {
  const s = await start({ premium: async () => false, reply: (n) => (n === 2 ? { kind: "not_recipe", dish_kind: "meal", recipe: null } : CARD) });
  t.after(s.close);
  const first = await s.call("/api/recipe-card", { body: { image: JPEG } });
  assert.equal(first.status, 200);
  assert.equal(first.json.free_photos_left, 2);
  const none = await s.call("/api/recipe-card", { body: { image: JPEG } });
  assert.equal(none.json.kind, "not_recipe");
  assert.equal(none.json.free_photos_left, 2, "a photo with no recipe is given back");
  assert.equal((await s.call("/api/recipe-card", { body: { image: JPEG } })).json.free_photos_left, 1);
  assert.equal((await s.call("/api/recipe-card", { body: { image: JPEG } })).json.free_photos_left, 0);
  const out = await s.call("/api/recipe-card", { body: { image: JPEG } });
  assert.equal(out.status, 402);
  assert.equal(out.json.code, "FREE_PHOTOS_USED");
  assert.equal(s.calls.length, 4, "no AI request once the free photos are used");
});

test("Saved sync keeps a person's own recipe marked as theirs", async (t) => {
  const s = await start(); t.after(s.close);
  await s.call("/api/saved-sync", { body: { base_version: 0, items: [item("a", "Nana's Stew", { mine: true }), item("b", "Soup", { mine: "yes", ai: true, unchecked: true })], removed: [] } });
  const got = (await s.call("/api/saved-sync")).json;
  assert.equal(got.items.find((x) => x.id === "a").mine, true);
  assert.equal(got.items.find((x) => x.id === "b").mine, undefined);
  // A recipe that wasn't double-checked still says so on another phone.
  assert.equal(got.items.find((x) => x.id === "b").unchecked, true);
});

const item = (id, title, extra = {}) => ({ id, saved_at: "2026-11-27T10:00:00.000Z", kind: "meal", recipe: { title, ingredients: [] }, photo_uri: "file:///phone/only.jpg", ...extra });

test("Saved sync keeps the account's list, drops phone-only photos, refuses stale versions, and reads back after Premium ends", async (t) => {
  let premium = true;
  const s = await start({ premium: async () => premium }); t.after(s.close);
  assert.deepEqual((await s.call("/api/saved-sync")).json, { version: 0, items: [], removed: [] });
  const put = await s.call("/api/saved-sync", { body: { base_version: 0, items: [item("a", "Soup", { folder: "Weeknight", image_url: "/images/soup.jpg" })], removed: [{ key: "meal|stew", at: new Date().toISOString() }] } });
  assert.deepEqual(put.json, { version: 1 });
  const got = (await s.call("/api/saved-sync")).json;
  assert.equal(got.version, 1);
  assert.equal(got.items[0].photo_uri, null, "a photo file only means something on one phone");
  assert.equal(got.items[0].folder, "Weeknight");
  assert.equal(got.items[0].image_url, "/images/soup.jpg");
  assert.equal(got.removed.length, 1);
  // Another phone saved in between: this one must merge again.
  const stale = await s.call("/api/saved-sync", { body: { base_version: 0, items: [], removed: [] } });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.code, "SYNC_CONFLICT");
  // Each account has its own copy.
  assert.equal((await s.call("/api/saved-sync", { user: "bob" })).json.items.length, 0);
  premium = false;
  assert.equal((await s.call("/api/saved-sync")).json.items.length, 1, "nothing saved is lost when Premium ends");
  assert.equal((await s.call("/api/saved-sync", { body: { base_version: 1, items: [], removed: [] } })).status, 402);
});

test("Saved sync refuses malformed items and too many recipes, and is deleted with the account", async (t) => {
  const s = await start(); t.after(s.close);
  for (const bad of [{ id: "", saved_at: "x" }, item("a", "Soup", { kind: "dessert" }), item("a", "Soup", { saved_at: "yesterday" }), item("a", "Soup", { recipe: { title: "" } })])
    assert.equal((await s.call("/api/saved-sync", { body: { base_version: 0, items: [bad], removed: [] } })).status, 400);
  const many = Array.from({ length: 501 }, (_, i) => item(`i${i}`, `Dish ${i}`));
  assert.equal((await s.call("/api/saved-sync", { body: { base_version: 0, items: many, removed: [] } })).status, 400);
  await s.call("/api/saved-sync", { body: { base_version: 0, items: [item("a", "Soup")], removed: [] } });
  assert.equal((await s.call("/api/account/delete", { body: {} })).status, 200);
  assert.equal(s.store.saved_sync.get("alice").version, 0);
});
