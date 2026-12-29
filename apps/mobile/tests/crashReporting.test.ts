// The crash sender: it needs a real project address, never gets in the way of the app's own error handling, and sends
// no message text.
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.2.3", android: { versionCode: 9 } } } }));
vi.mock("react-native", () => ({
  Platform: { OS: "android", constants: { ["Release"]: "15" } },
  Dimensions: { get: () => ({ width: 400, height: 800 }) },
}));
const DSN = `https://${"a".repeat(32)}@o1.ingest.sentry.io/2`;
const request = vi.fn();
const original = vi.fn();
let handler: (error: unknown, fatal?: boolean) => void = original;

async function load(dsn: string) {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_CRASH_DSN", dsn);
  handler = original;
  const hooks = { getGlobalHandler: vi.fn(() => handler), setGlobalHandler: vi.fn((next: typeof handler) => void (handler = next)) };
  vi.stubGlobal("ErrorUtils", hooks);
  vi.stubGlobal("fetch", request);
  return import("../src/crashReporting");
}
beforeEach(() => {
  request.mockReset().mockResolvedValue({ ok: true });
  original.mockReset();
});

it("sends nothing, and leaves error handling alone, without a valid project address", async () => {
  for (const dsn of ["", "https://example.com/collect"]) {
    const { report_crash } = await load(dsn);
    await report_crash(new Error("x"), "screen");
    handler(new Error("x"), true);
  }
  expect(request).not.toHaveBeenCalled();
  expect(original).toHaveBeenCalledTimes(2);
});

it("still runs the app's own handler, sends no message text, and swallows a failed send", async () => {
  request.mockRejectedValue(new Error("offline"));
  const { report_crash } = await load(DSN);
  const error = new Error("private dinner note");
  handler(error, true);
  expect(original).toHaveBeenCalledWith(error, true);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  const [url, init] = request.mock.calls[0];
  expect(url).toContain("https://o1.ingest.sentry.io/api/2/store/");
  expect(init.body).not.toContain("private dinner note");
  expect(JSON.parse(init.body)).toMatchObject({ level: "fatal", release: "Relish@1.2.3+9" });
  await expect(report_crash(error, "screen")).resolves.toBeUndefined();
});
