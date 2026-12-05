// AI credits: what "Create a recipe" costs, kept on the server so the balance can't be changed on a phone.
// Each account gets an allowance every calendar month (UTC), by plan. Nothing rolls over. Existing allowances are
// separate and unchanged: free photo scans, follow-ups and Premium's unlimited scans and versions use no credits.
//
// A generation reserves its cost first ("held"), so two quick taps can't both spend the last credits. It becomes
// "charged" only when a recipe comes back, and "refunded" when the AI call fails, is cancelled or can't be used.
// Every request carries a key the phone makes once per attempt: sending it again (a retry after a dropped connection)
// returns the recipe already made and never charges twice.
import { HttpError } from "./errors.js";

/**
 * Placeholder amounts until the product decision is made (see docs/AI-CREDITS.md). Override them with
 * MM_CREDIT_RULES_JSON, for example {"free_monthly":4,"premium_monthly":20,"costs":{"meal":2,"cocktail":2}}.
 */
export const DEFAULT_CREDIT_RULES = Object.freeze({
  // Ben, 2026-12-05: free accounts get some credits, fewer than Premium; renew on the 1st of each month.
  free_monthly: 4,
  premium_monthly: 20,
  costs: Object.freeze({ meal: 2, cocktail: 2 }),
});
// A held cost whose request never finished (the server stopped mid-call) stops counting after this long.
export const CREDIT_HOLD_MS = 5 * 60_000;
// How long a made recipe is kept so a retry with the same key can get it back.
const RESULT_KEPT_MS = 7 * 86_400_000;
// Rows older than this are removed; only the current month's matter for the balance.
const ROWS_KEPT_MS = 400 * 86_400_000;

const whole = (n) => Number.isSafeInteger(n) && n >= 0;

/** The credit rules from settings, checked. A bad setting stops the server from starting rather than guessing. */
export function credit_rules(env = {}) {
  if (!env.MM_CREDIT_RULES_JSON) return DEFAULT_CREDIT_RULES;
  let parsed;
  try { parsed = JSON.parse(env.MM_CREDIT_RULES_JSON); } catch { throw new Error("MM_CREDIT_RULES_JSON must be JSON."); }
  const rules = {
    free_monthly: parsed.free_monthly ?? DEFAULT_CREDIT_RULES.free_monthly,
    premium_monthly: parsed.premium_monthly ?? DEFAULT_CREDIT_RULES.premium_monthly,
    costs: { ...DEFAULT_CREDIT_RULES.costs, ...(parsed.costs ?? {}) },
  };
  if (![rules.free_monthly, rules.premium_monthly, rules.costs.meal, rules.costs.cocktail].every(whole) || !rules.costs.meal || !rules.costs.cocktail)
    throw new Error("Credit allowances must be whole numbers of 0 or more, and each cost at least 1.");
  return rules;
}

export class CreditError extends HttpError {}

const month_start = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
const next_month = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));

export function create_credit_store(db, { now = () => new Date(), rules = DEFAULT_CREDIT_RULES } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS credit_spends (
      user_id TEXT NOT NULL, request_key TEXT NOT NULL, period TEXT NOT NULL, feature TEXT NOT NULL, cost INTEGER NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, result_json TEXT,
      PRIMARY KEY (user_id, request_key)
    );
    CREATE INDEX IF NOT EXISTS credit_spends_user_period ON credit_spends(user_id, period);`);

  const allowance_for = (premium) => (premium ? rules.premium_monthly : rules.free_monthly);
  const cost_of = (feature) => {
    const cost = feature === "create_cocktail" ? rules.costs.cocktail : feature === "create_meal" ? rules.costs.meal : null;
    if (!cost) throw new Error(`No credit cost for ${feature}.`);
    return cost;
  };
  // Held costs count until they finish or go stale; charged ones count for the month.
  function used(user_id, at) {
    const period = month_start(at).toISOString();
    const stale = new Date(at.getTime() - CREDIT_HOLD_MS).toISOString();
    return db.prepare(`SELECT COALESCE(SUM(cost),0) AS n FROM credit_spends
      WHERE user_id=? AND period=? AND (status='charged' OR (status='held' AND updated_at>?))`).get(user_id, period, stale).n;
  }
  function balance(user_id, premium, at = now()) {
    const allowance = allowance_for(premium);
    const spent = used(user_id, at);
    return {
      premium: Boolean(premium),
      allowance,
      used: spent,
      balance: Math.max(0, allowance - spent),
      renews_at: next_month(at).toISOString(),
      costs: { meal: rules.costs.meal, cocktail: rules.costs.cocktail },
    };
  }

  return {
    rules,
    cost_of,
    balance,

    /**
     * Reserves a generation's cost. Returns { replay } when this key already made a recipe (nothing is charged
     * again), or { cost } once the cost is held. Throws CreditError 409 while the same key is still working, and 402
     * when the balance is too low.
     */
    hold({ user_id, premium, request_key, feature }) {
      const at = now();
      const cost = cost_of(feature);
      db.exec("BEGIN IMMEDIATE");
      try {
        const row = db.prepare("SELECT * FROM credit_spends WHERE user_id=? AND request_key=?").get(user_id, request_key);
        const stale = row?.status === "held" && Date.parse(row.updated_at) <= at.getTime() - CREDIT_HOLD_MS;
        if (row?.status === "charged") {
          db.exec("COMMIT");
          if (!row.result_json) throw new CreditError(410, "That recipe is no longer available. Create it again.", { code: "CREATE_EXPIRED" });
          return { replay: JSON.parse(row.result_json) };
        }
        if (row?.status === "held" && !stale)
          throw new CreditError(409, "This recipe is still being created. Please wait a moment.", { code: "CREATE_IN_PROGRESS" });
        if (row && row.feature !== feature) throw new CreditError(400, "Start a new request for a different recipe.");
        const available = allowance_for(premium) - used(user_id, at);
        if (available < cost)
          throw new CreditError(402, available > 0
            ? `This needs ${cost} AI credits and you have ${available}.`
            : "You have no AI credits left this month.", { code: "NO_CREDITS" });
        const stamp = at.toISOString();
        if (row) db.prepare("UPDATE credit_spends SET status='held', period=?, cost=?, updated_at=?, result_json=NULL WHERE user_id=? AND request_key=?")
          .run(month_start(at).toISOString(), cost, stamp, user_id, request_key);
        else db.prepare(`INSERT INTO credit_spends (user_id,request_key,period,feature,cost,status,created_at,updated_at)
          VALUES (?,?,?,?,?,'held',?,?)`).run(user_id, request_key, month_start(at).toISOString(), feature, cost, stamp, stamp);
        db.exec("COMMIT");
        return { cost };
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw error;
      }
    },

    /** The recipe came back: the held cost is spent, and the recipe is kept for a retry with the same key. */
    charge({ user_id, request_key, result }) {
      db.prepare("UPDATE credit_spends SET status='charged', updated_at=?, result_json=? WHERE user_id=? AND request_key=? AND status='held'")
        .run(now().toISOString(), JSON.stringify(result), user_id, request_key);
    },

    /** The generation failed, was cancelled or couldn't be used: the held cost is given back. */
    refund({ user_id, request_key }) {
      db.prepare("UPDATE credit_spends SET status='refunded', updated_at=? WHERE user_id=? AND request_key=? AND status='held'")
        .run(now().toISOString(), user_id, request_key);
    },

    prune() {
      const at = now().getTime();
      db.prepare("UPDATE credit_spends SET result_json=NULL WHERE result_json IS NOT NULL AND updated_at<?").run(new Date(at - RESULT_KEPT_MS).toISOString());
      db.prepare("DELETE FROM credit_spends WHERE created_at<?").run(new Date(at - ROWS_KEPT_MS).toISOString());
    },

    remove_user(user_id) {
      db.prepare("DELETE FROM credit_spends WHERE user_id=?").run(user_id);
    },

    records(user_id) {
      return db.prepare("SELECT user_id,request_key,period,feature,cost,status FROM credit_spends WHERE user_id=? ORDER BY created_at").all(user_id);
    },
  };
}
