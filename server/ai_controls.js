// The owner's controls over paid AI: an on/off switch and an optional daily spending limit for everyone together.
// Both live in the private ledger, so the switch works at once, without a release or a restart, and survives one.
// Shared with Votic (app_parts/ai_controls.js); when you fix a bug here, check the other repository.
import { AiLimitError } from "./errors.js";

const ALERT_STEPS = [50, 80, 100];

/** `daily_budget` is in US dollars; null means no daily limit (the monthly budget still applies). */
export function create_ai_controls(db, { now, daily_budget = null, log = console }) {
  db.exec("CREATE TABLE IF NOT EXISTS ai_controls (name TEXT PRIMARY KEY, value TEXT NOT NULL, changed_at TEXT NOT NULL)");
  const read = (name) => db.prepare("SELECT value FROM ai_controls WHERE name=?").get(name)?.value;
  const write = (name, value) => db.prepare(`INSERT INTO ai_controls(name,value,changed_at) VALUES(?,?,?)
    ON CONFLICT(name) DO UPDATE SET value=excluded.value,changed_at=excluded.changed_at`).run(name, value, now().toISOString());
  const day = () => now().toISOString().slice(0, 10);
  const spent_since = (from) => db.prepare("SELECT COALESCE(SUM(estimated_cost_usd),0) AS cost FROM ai_usage WHERE started_at>=?").get(from).cost;
  const spent_today = () => spent_since(day() + "T00:00:00.000Z");
  // Never set means on. Anything other than "on" means off, so a damaged value stops spending instead of allowing it.
  const is_on = () => (read("switch") ?? "on") === "on";
  /** One server warning at 50%, 80% and 100% of the day's limit. `full` is a call the limit refused. */
  const warn_owner = (full) => {
    if (!daily_budget) return;
    const percent = full ? 100 : (spent_today() / daily_budget) * 100;
    const reached = ALERT_STEPS.filter((step) => percent >= step).at(-1);
    // Warned already today, against this same limit? A changed limit starts its own warnings.
    const [warned_day, warned_limit, warned_step] = (read("alert") ?? "").split(":");
    if (!reached || (warned_day === day() && Number(warned_limit) === daily_budget && Number(warned_step) >= reached)) return;
    log.warn?.(`ALERT Relish AI spending reached ${reached}% of today's $${daily_budget.toFixed(2)} limit`);
    write("alert", `${day()}:${daily_budget}:${reached}`);
  };
  return {
    /** Runs inside the reservation's transaction, before any paid call. `cost` is the most the call can cost. */
    require_open(cost) {
      if (!is_on()) throw new AiLimitError("AI features are taking a short break. Everything else still works. Please try again later.", "AI_PAUSED");
      if (daily_budget !== null && spent_today() + cost > daily_budget)
        throw new AiLimitError("AI features have reached today's limit. Everything else still works. Please try again tomorrow.", "AI_PAUSED");
    },
    /** Best effort: a warning that can't be saved or logged never changes what happened to the call. */
    note_spending(full = false) {
      try { warn_owner(full); } catch { /* The next call tries again. */ }
    },
    over_daily_budget: (cost) => daily_budget !== null && is_on() && spent_today() + cost > daily_budget,
    set_on(on) { write("switch", on ? "on" : "off"); },
    status(monthly_budget) {
      return { on: is_on(), spent_today: spent_today(), daily_budget, spent_month: spent_since(day().slice(0, 7) + "-01T00:00:00.000Z"), monthly_budget };
    },
  };
}
