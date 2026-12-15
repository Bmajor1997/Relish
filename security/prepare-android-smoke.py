"""Prepare an offline fixture in the disposable native-verification checkout."""
from pathlib import Path

SOURCE = Path("apps/mobile/src")
USER = "android-ci-fixture"


def replace_once(path, before, after):
    file = SOURCE / path
    data = file.read_text()
    if data.count(before) != 1:
        raise SystemExit(f"Update the Android smoke fixture for {path}")
    file.write_text(data.replace(before, after))


replace_once(
    "AppContext.tsx",
    'import { type AppUser, firebase, firebaseConfigured } from "./auth/firebase";',
    'import type { AppUser } from "./auth/firebase";',
)

replace_once(
    "AppContext.tsx",
    '''  useEffect(
    () =>
      firebase.subscribe((next) => {
        set_user(next);
        set_ready(true);
      }),
    [],
  );''',
    f'''  useEffect(() => {{
    async function seed_fixture() {{
      const fixture_log = create_portion_log(AsyncStorage, "{USER}");
      await fixture_log.add_manual({{ name: "Saturday soup", kind: "meal", at: "2026-12-19T12:00", calories: 220 }});
      set_user({{ uid: "{USER}", email: null, providers: [], displayName: "Fixture" }});
      set_ready(true);
    }}
    void seed_fixture();
  }}, []);''',
)

replace_once(
    "AppContext.tsx",
    "() => create_api({ baseUrl: firebaseConfigured ? process.env.EXPO_PUBLIC_API_BASE_URL : undefined, id_token: firebase.id_token }),",
    f'''(): Api => ({{
      ...create_api({{ baseUrl: undefined, id_token: async () => null }}),
      async calorie_estimate(text) {{
        const fixture_log = create_portion_log(AsyncStorage, "{USER}");
        // Reply only after Save persisted the pending request. Each poll reads the actual device log storage.
        for (let attempt = 0; attempt < 120; attempt++) {{
          const entries = await fixture_log.list();
          if (entries.some((entry) => entry.manual && entry.pending?.text === text)) {{
            return {{
              items: [{{ name: text, kind: "food", quantity: 1, unit: "egg", grams_or_ml: 50,
                calories: 72, protein_g: 6, carbs_g: 1, fat_g: 5, confidence: "high" }}],
              total_calories: 72,
              understood_as: "1 egg",
            }};
          }}
          await new Promise((resolve) => setTimeout(resolve, 500));
        }}
        throw new Error("The Android smoke entry never reached the pending nutrition queue.");
      }},
    }}),''',
)

replace_once(
    "onboarding/onboarding.ts",
    "  done: false,",
    "  done: true,\n  estimate_privacy_seen: true,",
)
replace_once(
    "tips/tips.ts",
    "  if (!raw) return new Set();",
    '  if (!raw) return new Set(["snap"]);',
)
replace_once(
    "ui/useLocalClock.ts",
    """  const [now, set_now] = useState(() => new Date());
  const refresh = useCallback(() => set_now(new Date()), []);""",
    """  const [now] = useState(() => new Date(2026, 11, 20, 8));
  const refresh = useCallback(() => {}, []);""",
)
