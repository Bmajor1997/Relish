import { describe, expect, it } from "vitest";
import config from "../app.json";

describe("Revel app configuration", () => {
  it("shows the name Revel, including in the camera and photo permission prompts", () => {
    expect(config.expo.name).toBe("Revel");
    const plugins = JSON.stringify(config.expo.plugins);
    expect(plugins).toContain("Allow Revel to photograph a meal or a cocktail");
    expect(plugins).toContain("Allow Revel to use a photo of a meal or a cocktail");
    expect(plugins).not.toMatch(/Relish|Recipeak|Recipeek/);
  });

  it("keeps the identifiers that installs, sign-in, subscriptions and links depend on", () => {
    // Changing any of these would make a new app in the stores, break Google/Apple sign-in, or orphan links.
    expect(config.expo.slug).toBe("meals-and-mixers");
    expect(config.expo.scheme).toBe("mealsandmixers");
    expect(config.expo.android.package).toBe("com.mealsandmixers.app");
    expect(config.expo.ios.bundleIdentifier).toBe("com.mealsandmixers.app");
    expect(config.expo.icon).toBe("./assets/icon.png");
  });
});

describe("Revel legal pages", () => {
  it("name Revel, and mention the former names only to say the app was renamed", async () => {
    const fs = await import("node:fs");
    for (const page of ["privacy", "terms"]) {
      const html = fs.readFileSync(new URL(`../../../server/legal/${page}.html`, import.meta.url), "utf8");
      expect(html, page).toMatch(/<h1>Revel (Privacy Policy|Terms of Use)<\/h1>/);
      expect(html.match(/Relish|Recipeak/g), page).toHaveLength(2);
      expect(html, page).toContain("Revel was previously called Relish and, before that, Recipeak; only the name has changed.");
    }
  });
});
