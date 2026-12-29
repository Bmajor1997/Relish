import { readFileSync, statSync } from "node:fs";

// Public, non-personal response. The file and its parent are controlled by the operator.
export function build_policy(file) {
  try {
    if (!file || !file.startsWith("/")) return {};
    const info = statSync(file);
    if (!info.isFile() || info.size > 4096 || (info.mode & 0o022)) return {};
    const config = JSON.parse(readFileSync(file, "utf8"));
    const result = {};
    for (const platform of ["android", "ios"]) {
      const row = config?.[platform];
      if (!row) continue;
      const { minimum, recommended, confirmed_public, apple_id } = row;
      if (![minimum, recommended, confirmed_public].every((n) => Number.isSafeInteger(n) && n >= 0)
          || minimum > recommended || recommended > confirmed_public) continue;
      if (platform === "ios" && (typeof apple_id !== "string" || !/^[1-9][0-9]{5,11}$/.test(apple_id))) continue;
      result[platform] = { minimum, recommended, confirmed_public,
        store: platform === "ios" ? "https://apps.apple.com/app/id" + apple_id : "https://play.google.com/store/apps/details?id=com.mealsandmixers.app" };
    }
    return result;
  } catch {
    return {};
  }
}
