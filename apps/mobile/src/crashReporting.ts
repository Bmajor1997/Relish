import Constants from "expo-constants";
import { Platform, Dimensions } from "react-native";
import { crash_event } from "./crashEvent";

type Handler = (error: Error, fatal?: boolean) => void;
type Hooks = { getGlobalHandler: () => Handler; setGlobalHandler: (handler: Handler) => void };

export async function report_crash(error: unknown, kind: "screen" | "fatal" | "unhandled") {
  try {
    const dsn = process.env.EXPO_PUBLIC_CRASH_DSN;
    const match = dsn && /^https:\/\/([a-f0-9]{32})@(o[0-9]+\.ingest(?:\.(?:us|de))?\.sentry\.io)\/([0-9]+)$/.exec(dsn);
    if (!match) return;

    const { width, height } = Dimensions.get("screen");
    const build =
      Platform.OS === "android"
        ? (Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode)
        : (Constants.platform?.ios?.buildNumber ?? Constants.expoConfig?.ios?.buildNumber);
    const os = Platform.OS === "android" ? Platform.constants.Release : String(Platform.Version);
    const event = crash_event(
      error instanceof Error ? error.stack : null,
      kind,
      Platform.OS,
      os,
      Constants.expoConfig?.version ?? "",
      String(build ?? ""),
      Math.min(width, height) >= 600,
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      await fetch("https://" + match[2] + "/api/" + match[3] + "/store/?sentry_version=7&sentry_key=" + match[1], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        redirect: "error",
        body: JSON.stringify(event),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Diagnostics must never replace the original error or start another crash.
    return;
  }
}
const hooks = (globalThis as typeof globalThis & { ErrorUtils?: Hooks }).ErrorUtils;
if (hooks && process.env.EXPO_PUBLIC_CRASH_DSN) {
  const original = hooks.getGlobalHandler();
  hooks.setGlobalHandler((error, fatal) => {
    void report_crash(error, fatal ? "fatal" : "unhandled");
    original(error, fatal);
  });
}
