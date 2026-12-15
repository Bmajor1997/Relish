// Guards a Premium screen however it was opened (a button, a link, or coming back after Premium ended). The server
// decides who has Premium (it checks RevenueCat); while it is asked, a spinner shows. Without Premium the paywall opens,
// and this screen says what is kept: the person's planner, pantry and list stay on the phone for when Premium returns.
import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { useCamera } from "../camera/CameraProvider";
import { Button, Notice, useTheme } from "../ui/theme";
import { PLAN_TIMEOUT_MS, within } from "../settings/usePlan";
import type { PaywallReason } from "./plans";

type Access = "checking" | "premium" | "free" | "unknown";

export function PremiumGate({
  reason,
  kept,
  children,
  on_back,
}: {
  reason: PaywallReason;
  kept: string;
  children?: ReactNode;
  /** Instead of going back a screen (a section of the Kitchen tab goes back to Saved). */
  on_back?: () => void;
}) {
  const { colors, type } = useTheme();
  const { api } = useApp();
  const { photosLeft, refresh_allowance } = useCamera();
  const [access, set_access] = useState<Access>(photosLeft === null ? "premium" : "checking");
  const shown_paywall = useRef(false);

  const check = useCallback(() => {
    let live = true;
    // Asked again each time the screen is shown, so buying, restoring or Premium ending is noticed. An unreachable
    // server gives up after 8 seconds, like the Premium screen.
    within(api.allowance(), PLAN_TIMEOUT_MS).then(
      (a) => {
        if (!live) return;
        set_access(a.premium ? "premium" : "free");
        refresh_allowance();
        if (!a.premium && !shown_paywall.current) {
          shown_paywall.current = true;
          router.push({ pathname: "/upgrade", params: { reason } });
        }
      },
      () => live && set_access((now) => (now === "premium" ? "premium" : "unknown")),
    );
    return () => {
      live = false;
    };
  }, [api, reason, refresh_allowance]);
  useFocusEffect(check);

  if (access === "premium") return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 20, justifyContent: "center", gap: 8 }}>
      {access === "checking" && (
        <View style={{ alignItems: "center", gap: 12 }} accessible accessibilityLabel="Checking your Premium status">
          <ActivityIndicator size="large" color={colors.accentInk} />
          <Text style={type.muted}>Checking your Premium status…</Text>
        </View>
      )}
      {access === "free" && (
        <>
          <Notice>{`This is part of Premium. ${kept}`}</Notice>
          <Button label="See Premium" onPress={() => router.push({ pathname: "/upgrade", params: { reason } })} />
          <Button
            label="Go back"
            variant="secondary"
            onPress={() => (on_back ? on_back() : router.canGoBack() ? router.back() : router.replace("/"))}
          />
        </>
      )}
      {access === "unknown" && (
        <>
          <Notice>{"Couldn't check your Premium status. Check your connection and try again."}</Notice>
          <Button
            label="Try again"
            variant="secondary"
            onPress={() => {
              set_access("checking");
              check();
            }}
          />
        </>
      )}
    </View>
  );
}
