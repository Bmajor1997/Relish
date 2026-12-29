import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, findNodeHandle, Image, Linking, Modal, Platform, ScrollView, Text, View } from "react-native";
import { usePathname } from "expo-router";
import { nativeBuildVersion } from "expo-application";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { update_offer, reminder_due, fetch_offer } from "./buildPolicy";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Notice, useTheme } from "./ui/theme";

// The outline place setting from the Premium page.
const art = require("../assets/paywall-art.png");

/** Required updates cover the app; optional ones are a weekly reminder on the Settings tab. See docs/MOBILE_BUILDS.md. */
export function UpdateNotice() {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  const [offer, set_offer] = useState<ReturnType<typeof update_offer>>(null);
  const [failed, set_failed] = useState(false);
  const [remind, set_remind] = useState(false);
  useEffect(() => {
    let generation = 0;
    let pending: AbortController | undefined;
    async function check() {
      const current = ++generation;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const base = process.env.EXPO_PUBLIC_API_BASE_URL;
        if (!base) return;
        const next = await fetch_offer(base, Platform.OS, nativeBuildVersion, controller.signal);
        if (current === generation) {
          set_failed(false);
          // The same offer again keeps the notice on screen: coming back to the app must not hide this week's reminder.
          set_offer((shown) => (shown && next && shown.required === next.required && shown.version === next.version ? shown : next));
        }
      } catch {
        if (current === generation) set_offer(null);
      } finally {
        clearTimeout(timeout);
      }
    }
    void check();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      generation++;
      pending?.abort();
      listener.remove();
    };
  }, []);
  useEffect(() => {
    let live = true;
    // Only offer a nonmodal reminder on a settings landing page, never in an editor.
    if (offer && !offer.required && path === "/settings") {
      const key = "update-reminder:" + Platform.OS + ":" + offer.version;
      void AsyncStorage.getItem(key)
        .then(async (last) => {
          if (!live) return;
          if (!reminder_due(last, Date.now())) {
            set_remind(false);
            return;
          }
          await AsyncStorage.setItem(key, String(Date.now()));
          if (live) set_remind(true);
        })
        .catch(() => set_remind(false));
    }
    return () => {
      live = false;
      if (offer && !offer.required) set_remind(false);
    };
  }, [offer, path]);
  if (!offer || (!offer.required && (!remind || path !== "/settings"))) return null;
  function focus_heading() {
    const id = findNodeHandle(heading.current);
    if (id) AccessibilityInfo.setAccessibilityFocus(id);
  }
  function open_store(store: string) {
    set_failed(false);
    void Linking.openURL(store).catch(() => {
      set_failed(true);
      AccessibilityInfo.announceForAccessibility("Could not open the store. Please try again.");
    });
  }
  const problem = failed && <Notice tone="error">Could not open the store. Please try again.</Notice>;
  if (offer.required)
    return (
      <Modal visible onShow={focus_heading} onRequestClose={focus_heading}>
        <ScrollView
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
        >
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
            <Image source={art} style={{ width: 260, height: 150 }} resizeMode="contain" accessible={false} />
            <Text ref={heading} accessibilityRole="header" style={[type.display, { textAlign: "center" }]}>
              Time for an update
            </Text>
            <Text style={[type.body, { color: colors.muted, textAlign: "center" }]}>
              This version of Relish is no longer supported. Update to keep finding recipes.
            </Text>
            {problem}
          </View>
          <Button label="Update Relish" hint="Opens Relish in the app store" onPress={() => open_store(offer.store)} />
        </ScrollView>
      </Modal>
    );
  return (
    <View style={{ maxHeight: "50%", backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 4 }}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={type.title}>
          An update is available
        </Text>
        <Text style={type.muted}>You can update now or keep using this version.</Text>
        {problem}
        <Button label="Update Relish" hint="Opens Relish in the app store" onPress={() => open_store(offer.store)} />
        <Button label="Later" variant="secondary" onPress={() => set_remind(false)} />
      </ScrollView>
    </View>
  );
}
