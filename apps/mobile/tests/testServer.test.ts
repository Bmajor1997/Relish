import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("@firebase/app", () => ({ getApp: vi.fn(), getApps: vi.fn(() => []), initializeApp: vi.fn() }));
vi.mock("@firebase/auth", () => ({
  initializeAuth: vi.fn(() => ({ currentUser: null })),
  getAuth: vi.fn(() => ({ currentUser: null })),
  getReactNativePersistence: undefined,
  connectAuthEmulator: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
}));

const SERVER = "http://10.0.2.2:8787";
const load = () => import("../src/auth/firebase");

describe("the recipe server test mode may use", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("__DEV__", true);
    vi.stubEnv("EXPO_PUBLIC_TEST_SERVER_URL", SERVER);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is never used by a released build, whatever the setting says", async () => {
    vi.stubGlobal("__DEV__", false);
    const { firebase, test_server_url } = await load();
    firebase.start_test_mode();
    expect(test_server_url).toBeUndefined();
    expect(await firebase.id_token()).toBeNull();
  });

  it("is never used by a build with Firebase settings", async () => {
    for (const name of ["API_KEY", "PROJECT_ID", "APP_ID"]) vi.stubEnv(`EXPO_PUBLIC_FIREBASE_${name}`, "set");
    const { firebase, test_server_url } = await load();
    firebase.start_test_mode();
    expect(test_server_url).toBeUndefined();
    expect(await firebase.id_token()).toBeNull();
  });

  it("identifies the test user only after test mode starts, and never as another account", async () => {
    const { firebase, test_server_url } = await load();
    expect(test_server_url).toBe(SERVER);
    expect(await firebase.id_token()).toBeNull();
    firebase.start_test_mode();
    expect(await firebase.id_token()).toBe("test-mode");
    expect(await firebase.id_token("someone-else")).toBeNull();
  });

  it("stays off without the setting, so test mode works with no server", async () => {
    vi.stubEnv("EXPO_PUBLIC_TEST_SERVER_URL", "");
    const { firebase, test_server_url } = await load();
    firebase.start_test_mode();
    expect(test_server_url).toBeUndefined();
    expect(await firebase.id_token()).toBeNull();
  });
});

describe("the stand-in for the sign-in service", () => {
  const sign_in = async (dev: boolean, address: string) => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal("__DEV__", dev);
    vi.stubEnv("EXPO_PUBLIC_TEST_AUTH_URL", address);
    for (const name of ["API_KEY", "PROJECT_ID", "APP_ID"]) vi.stubEnv(`EXPO_PUBLIC_FIREBASE_${name}`, "set");
    const { firebase } = await load();
    await firebase.sign_in("ada@example.com", "password");
    return vi.mocked((await import("@firebase/auth")).connectAuthEmulator).mock.calls.map((call) => call[1]);
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is never used by a released build, whatever the setting says", async () => {
    expect(await sign_in(false, SERVER)).toEqual([]);
  });

  it("is used by a development build only when it is asked for", async () => {
    expect(await sign_in(true, "")).toEqual([]);
    expect(await sign_in(true, SERVER)).toEqual([SERVER]);
  });
});
