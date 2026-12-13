import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAN,
  FREE_SAVED_RECIPES,
  paywall_eyebrow,
  FREE_TRIAL_DAYS,
  PLANS,
  plan_detail,
  trial_terms,
  yearly_per_month,
  yearly_saving_percent,
} from "../src/paywall/plans";

describe("paywall plans", () => {
  it("uses the fallback US prices and trial", () => {
    expect(PLANS.monthly.priceUsd).toBe(5.99);
    expect(PLANS.yearly.priceUsd).toBe(39.99);
    expect(FREE_TRIAL_DAYS).toBe(7);
    expect(DEFAULT_PLAN).toBe("yearly");
  });

  it("explains why the paywall opened", () => {
    expect(FREE_SAVED_RECIPES).toBe(10);
    expect(paywall_eyebrow("photos")).toBe("YOU'VE USED YOUR 3 FREE PHOTOS");
    expect(paywall_eyebrow("saved")).toBe("YOU'VE SAVED YOUR 10 FREE RECIPES");
    expect(paywall_eyebrow("own_recipes")).toBe("YOU'VE ADDED YOUR 3 FREE RECIPES");
    expect(paywall_eyebrow("versions")).toBe("MORE DIET VERSIONS WITH PREMIUM");
  });

  it("works out the yearly deal without overstating it", () => {
    expect(yearly_per_month()).toBe(3.33);
    expect(yearly_saving_percent()).toBe(44);
  });

  it("writes the plan and trial lines shown on the paywall", () => {
    expect(plan_detail("yearly")).toBe("$39.99 / year · just $3.33 / month");
    expect(plan_detail("monthly")).toBe("$5.99 / month");
    expect(trial_terms("yearly")).toBe("Free for 7 days, then $39.99 / year. Cancel anytime in Google Play.");
    expect(trial_terms("monthly")).toBe("Free for 7 days, then $5.99 / month. Cancel anytime in Google Play.");
  });
});
