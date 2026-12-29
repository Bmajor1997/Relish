import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, findNodeHandle, Linking, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { usePathname } from "expo-router";
import { nativeBuildVersion } from "expo-application";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { update_offer, reminder_due, fetch_offer } from "./buildPolicy";
import { useTheme } from "./ui/theme";
export function UpdateNotice() {
  const colors = useTheme().colors;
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
          set_remind(false);
          set_offer(next);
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
  const text = { color: colors.text, fontSize: 18 };
  function focus_heading() {
    const id = findNodeHandle(heading.current);
    if (id) AccessibilityInfo.setAccessibilityFocus(id);
  }
  const content = (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16, flexGrow: 1, justifyContent: "center", backgroundColor: colors.background }}>
      <Text ref={heading} accessibilityRole="header" accessibilityLiveRegion="polite" style={[text, { fontWeight: "bold" }]}>
        {offer.required ? "Please update to continue" : "An update is available"}
      </Text>
      <Text style={text}>
        {offer.required
          ? "This build is no longer supported. Install the latest version from the store."
          : "You can update now or keep using this version."}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Update"
        style={{ minHeight: 48, justifyContent: "center" }}
        onPress={() =>
          void Linking.openURL(offer.store).catch(() => {
            set_failed(true);
            AccessibilityInfo.announceForAccessibility("Could not open the store. Please try again.");
          })
        }
      >
        <Text style={[text, { textDecorationLine: "underline" }]}>Update</Text>
      </Pressable>
      {failed && (
        <Text accessibilityRole="alert" style={text}>
          Could not open the store. Please try again.
        </Text>
      )}
      {!offer.required && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Later"
          onPress={() => set_remind(false)}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={text}>Later</Text>
        </Pressable>
      )}
    </ScrollView>
  );
  return offer.required ? (
    <Modal visible onShow={focus_heading} onRequestClose={focus_heading}>
      {content}
    </Modal>
  ) : (
    <View style={{ maxHeight: "45%" }}>{content}</View>
  );
}
