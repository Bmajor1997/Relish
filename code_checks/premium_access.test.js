import test from "node:test";
import assert from "node:assert/strict";
import { create_premium_authorizer, has_premium_entitlement, PremiumVerificationError } from "../server/premium_access.js";

// Who gets paid features. A wrong answer either gives them away or locks out someone who paid.
const NOW = Date.parse("2026-06-01T00:00:00Z");
const customer = (premium, rest = {}) => ({ subscriber: { entitlements: premium ? { premium } : {}, ...rest } });
const bought = { purchase_date: "2026-01-01T00:00:00Z" };

test("access follows the paid-through date exactly", () => {
  const allowed = (entitlement) => has_premium_entitlement(customer({ ...bought, ...entitlement }), "premium", NOW);
  assert.equal(allowed({ expires_date: "2026-06-01T00:00:00.001Z" }), true, "one millisecond left");
  assert.equal(allowed({ expires_date: "2026-06-01T00:00:00Z" }), false, "ended now");
  assert.equal(allowed({ expires_date: "2026-05-01T00:00:00Z" }), false, "ended");
  assert.equal(allowed({ expires_date: null }), true, "lifetime");
  assert.equal(allowed({ expires_date: "2026-05-31T00:00:00Z", grace_period_expires_date: "2026-06-05T00:00:00Z" }), true, "billing grace");
  assert.equal(allowed({ expires_date: "2026-05-01T00:00:00Z", grace_period_expires_date: "2026-05-05T00:00:00Z" }), false, "grace ended");
  assert.equal(allowed({ purchase_date: "2026-06-01T00:00:00.001Z", expires_date: null }), false, "not started");
  assert.equal(allowed({ purchase_date: "2026-06-01T00:00:00Z", expires_date: null }), true, "starts now");
});

test("no entitlement, or a different one, is not Premium", () => {
  assert.equal(has_premium_entitlement(customer(null), "premium", NOW), false);
  assert.equal(has_premium_entitlement({ subscriber: { entitlements: { other: { ...bought, expires_date: null } } } }, "premium", NOW), false);
  assert.equal(has_premium_entitlement(customer(null), "constructor", NOW), false, "a built-in property is not an entitlement");
});

test("damaged subscription data is an error, never a yes or a no", () => {
  for (const data of [null, undefined, {}, { subscriber: null }, { subscriber: {} }, { subscriber: { entitlements: [] } }, { subscriber: { entitlements: "premium" } },
    customer({ expires_date: null }), customer({ purchase_date: "soon", expires_date: null }), customer({ purchase_date: 5, expires_date: null }),
    customer({ ...bought }), customer({ ...bought, expires_date: "later" }), customer({ ...bought, expires_date: "2027-01-01T00:00:00Z", grace_period_expires_date: "later" })])
    assert.throws(() => has_premium_entitlement(data, "premium", NOW), PremiumVerificationError, JSON.stringify(data));
  assert.equal(new PremiumVerificationError().status, 503);
});

const env = { REVENUECAT_SECRET_API_KEY: " sk-test " };
const reply = (data, ok = true) => async () => ({ ok, json: async () => data });
const plus = { ...bought, expires_date: "2027-01-01T00:00:00Z", product_identifier: "plus" };

test("the check asks RevenueCat about this exact person and keeps the key in the header", async () => {
  const calls = [];
  const authorize = create_premium_authorizer(env, { now: () => NOW, fetch_impl: async (url, options) => { calls.push([url, options]); return reply(customer(plus))(); } });
  assert.equal(await authorize("a/b?c"), true);
  const [[url, options]] = calls;
  assert.equal(url, "https://api.revenuecat.com/v1/subscribers/a%2Fb%3Fc");
  assert.equal(options.headers.Authorization, "Bearer sk-test");
  assert.equal(options.redirect, "error");
});

test("nobody is Premium without an account, and nobody can be checked without a key", async () => {
  const never = async () => { throw new Error("must not be called"); };
  const authorize = create_premium_authorizer(env, { fetch_impl: never });
  for (const uid of ["", undefined, null, 7]) assert.deepEqual(await authorize.subscription(uid), { allowed: false, productId: null, store: null });
  for (const key of ["", "  ", undefined]) await assert.rejects(create_premium_authorizer({ REVENUECAT_SECRET_API_KEY: key }, { fetch_impl: never })("alice"), PremiumVerificationError);
  for (const id of ["", " ", "a b", "premium!", "!premium"]) assert.throws(() => create_premium_authorizer({ ...env, REVENUECAT_ENTITLEMENT_ID: id }), /REVENUECAT_ENTITLEMENT_ID/);
});

test("a failed, damaged or silent reply is an error, not a denial", async () => {
  const check = (fetch_impl, options) => create_premium_authorizer(env, { now: () => NOW, fetch_impl, ...options })("alice");
  await assert.rejects(check(reply(customer(plus), false)), PremiumVerificationError);
  await assert.rejects(check(reply({})), PremiumVerificationError);
  await assert.rejects(check(async () => { throw new Error("offline sk-test"); }), (error) => error instanceof PremiumVerificationError && !/sk-test/.test(error.message));
  let signal;
  await assert.rejects(check((_url, options) => { signal = options.signal; return new Promise(() => {}); }, { timeoutMs: 5 }), PremiumVerificationError);
  assert.equal(signal.aborted, true, "the request is cancelled at the deadline");
});

test("only a confirmed subscriber is remembered, and only for a minute", async () => {
  let now = NOW, calls = 0, data = customer(null);
  const options = { now: () => now, fetch_impl: async () => { calls += 1; return reply(data)(); } };
  const authorize = create_premium_authorizer(env, options);
  assert.equal(await authorize("alice"), false);
  data = customer(plus);
  assert.equal(await authorize("alice"), true, "a new purchase works on the next request");
  assert.equal(calls, 2);
  now += 59_999;
  assert.equal(await authorize("alice"), true);
  assert.equal(calls, 2, "remembered");
  now += 1;
  data = customer(null);
  assert.equal(await authorize("alice"), false, "a refund takes effect within a minute");
  data = customer({ ...plus, expires_date: null });
  assert.equal(await authorize("alice"), true);
  data = customer(null);
  authorize.forget("alice");
  assert.equal(await authorize("alice"), false, "a RevenueCat event takes effect at once");
  data = customer(plus);
  calls = 0;
  const uncached = create_premium_authorizer(env, { ...options, cacheMs: 0 });
  await uncached("alice");
  await uncached("alice");
  assert.equal(calls, 2, "a zero cache time turns remembering off");
});

test("the plan is identified by its store product, with Google Play's base plan", async () => {
  const profile = (subscriptions, entitlement = plus) => create_premium_authorizer(env, { now: () => NOW, fetch_impl: reply(customer(entitlement, { subscriptions })) }).subscription("alice");
  const period = { periodStart: plus.purchase_date, periodEnd: plus.expires_date };
  assert.deepEqual(await profile({ plus: { store: "play_store", product_plan_identifier: "annual" } }), { allowed: true, productId: "plus:annual", store: "play_store", ...period });
  assert.deepEqual(await profile({ plus: { store: "play_store", product_plan_identifier: "" } }), { allowed: true, productId: "plus", store: "play_store", ...period });
  assert.deepEqual(await profile({ plus: { store: "play_store" } }), { allowed: true, productId: "plus", store: "play_store", ...period });
  assert.deepEqual(await profile({ plus: { store: "app_store", product_plan_identifier: "annual" } }), { allowed: true, productId: "plus", store: "app_store", ...period });
  assert.deepEqual(await profile(undefined), { allowed: true, productId: "plus", store: null, ...period });
  assert.deepEqual(await profile({}, { ...plus, product_identifier: undefined }), { allowed: true, productId: null, store: null, ...period });
});

test("an event during a check is answered from a fresh one, whichever way it changed", async () => {
  const paid = customer(plus), unpaid = customer(null);
  for (const [first, second, expected] of [[paid, unpaid, false], [unpaid, paid, true], [paid, paid, true]]) {
    const held = Promise.withResolvers();
    let calls = 0;
    const authorize = create_premium_authorizer(env, { now: () => NOW, fetch_impl: async () => { calls += 1; return calls === 1 ? { ok: true, json: () => held.promise } : reply(second)(); } });
    const waiting = Promise.all([authorize("alice"), authorize("alice")]);
    authorize.forget("alice");
    held.resolve(first);
    assert.deepEqual(await waiting, [expected, expected]);
    assert.equal(calls, 2, "both requests share the second check");
    assert.equal(await authorize("alice"), expected);
    assert.equal(calls, expected ? 2 : 3, "only the fresh answer is remembered");
  }
});

test("a check that keeps being interrupted stops after the second try", async () => {
  let calls = 0;
  const authorize = create_premium_authorizer(env, { now: () => NOW, fetch_impl: async () => { calls += 1; return { ok: true, json: async () => { authorize.forget("alice"); return customer(plus); } }; } });
  await assert.rejects(authorize("alice"), PremiumVerificationError);
  assert.equal(calls, 2);
});

test("someone in billing grace is remembered like any other subscriber, until grace ends", async () => {
  let now = NOW, calls = 0;
  const grace = { ...plus, expires_date: "2026-05-31T00:00:00Z", grace_period_expires_date: "2026-06-01T00:00:30Z" };
  const authorize = create_premium_authorizer(env, { now: () => now, fetch_impl: async () => { calls += 1; return reply(customer(grace))(); } });
  assert.equal(await authorize("alice"), true);
  now += 29_999;
  assert.equal(await authorize("alice"), true);
  assert.equal(calls, 1);
  now += 1;
  assert.equal(await authorize("alice"), false);
  assert.equal(calls, 2);
});
