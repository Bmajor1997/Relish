// How Settings and "Create a recipe" describe AI credits. The numbers always come from the server.
import type { CreditBalance, Kind } from "../recipes/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "January 1": the renewal day. Credits renew at midnight UTC, so the UTC date is the one shown. */
export function renewal_day(iso: string): string {
  const date = new Date(iso);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

const credits_word = (n: number) => `${n} AI ${n === 1 ? "credit" : "credits"}`;

/** The balance line and the detail under it, for each state Settings can be in. */
export function credit_summary(credits: CreditBalance): { headline: string; detail: string } {
  const renews = `Renews ${renewal_day(credits.renews_at)}. Unused credits don't carry over.`;
  if (credits.allowance === 0)
    return {
      headline: "No AI credits on your plan",
      detail: credits.premium
        ? "Your plan doesn't include AI credits right now."
        : "Premium includes AI credits every month for creating recipes with AI.",
    };
  if (credits.balance === 0)
    return { headline: "No AI credits left this month", detail: `You've used all ${credits.allowance}. ${renews}` };
  return {
    headline: `${credits.balance} of ${credits.allowance} AI credits left`,
    detail: `${credits.used} used this month. ${renews}`,
  };
}

/** What uses credits and what doesn't, so AI generation is never confused with free editing. */
export function credits_explainer(credits: CreditBalance | null): string {
  const cost = credits
    ? credits.costs.meal === credits.costs.cocktail
      ? `${credits_word(credits.costs.meal)} each`
      : `${credits_word(credits.costs.meal)} for a meal, ${credits_word(credits.costs.cocktail)} for a cocktail`
    : "a few AI credits each";
  return `AI credits are used only when Relish creates a new meal or cocktail for you with AI (${cost}). Editing a recipe yourself, making your own copy of a Relish recipe and everything else in the app are free and use no credits. Photo scans use your plan's scans, not credits.`;
}

/** The question asked before creating: the exact cost, from the server's rules. */
export function create_question(kind: Kind, credits: CreditBalance): string {
  const cost = kind === "cocktail" ? credits.costs.cocktail : credits.costs.meal;
  return `Creating this ${kind === "cocktail" ? "cocktail" : "meal"} uses ${credits_word(cost)}. Create it?`;
}

/** Whether the balance covers creating one of these, and if not, why. */
export function can_create(kind: Kind, credits: CreditBalance): { ok: true } | { ok: false; reason: string } {
  const cost = kind === "cocktail" ? credits.costs.cocktail : credits.costs.meal;
  if (credits.balance >= cost) return { ok: true };
  if (credits.allowance === 0)
    return {
      ok: false,
      reason: credits.premium
        ? "Your plan doesn't include AI credits right now."
        : `Creating a recipe with AI uses ${credits_word(cost)}. Premium includes AI credits every month.`,
    };
  return {
    ok: false,
    reason: `This needs ${credits_word(cost)} and you have ${credits.balance}. Credits renew ${renewal_day(credits.renews_at)}.`,
  };
}
