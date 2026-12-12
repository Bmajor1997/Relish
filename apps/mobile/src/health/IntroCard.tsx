// The one-time introduction card for a screen (introductions.ts): its line from copy.ts and a "Got it" button that
// dismisses it for good. Nothing shows until the saved list is read, so a dismissed card never flashes on.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useContext, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { OnboardingContext } from "../onboarding/onboardingContext";
import { useTheme } from "../ui/theme";
import { WHATS_NEW } from "./copy";
import { create_intro_store, intro_due, type IntroScreen } from "./introductions";

export function IntroCard({ screen }: { screen: IntroScreen }) {
  const { user } = useApp();
  // Read directly (not useOnboarding), so a screen shown outside the provider simply shows no card.
  const onboarding = useContext(OnboardingContext);
  const { colors, type } = useTheme();
  const uid = user?.uid ?? null;
  const store = useMemo(() => (uid ? create_intro_store(AsyncStorage, uid) : null), [uid]);
  const [dismissed, set_dismissed] = useState<{ uid: string; seen: ReadonlySet<IntroScreen> } | null>(null);
  useEffect(() => {
    if (!store || !uid) return;
    let live = true;
    store.load().then(
      (seen) => live && set_dismissed({ uid, seen }),
      // Storage couldn't be read: leave the card out rather than show it every visit.
      () => live && set_dismissed({ uid, seen: new Set([screen]) }),
    );
    return () => {
      live = false;
    };
  }, [store, uid, screen]);
  const due = intro_due(screen, {
    signed_in: !!uid,
    tour_done: !!onboarding?.loaded && onboarding.values.done === true,
    dismissed: dismissed?.uid === uid ? dismissed.seen : null,
  });
  if (!due) return null;
  const dismiss = () => {
    if (!uid) return;
    set_dismissed((current) => ({ uid, seen: new Set([...(current?.seen ?? []), screen]) }));
    void store?.dismiss(screen).catch(() => undefined);
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`intro-${screen}`}>
      <Ionicons name="sparkles-outline" size={20} color={colors.muted} accessible={false} />
      <Text style={[type.body, { flex: 1 }]}>{WHATS_NEW[screen]}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Got it"
        accessibilityHint="Hides this note for good"
        onPress={dismiss}
        style={styles.close}
      >
        <Text style={[type.body, { fontWeight: "600", textDecorationLine: "underline" }]}>Got it</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
    padding: 16,
    marginVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  close: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 8 },
});
