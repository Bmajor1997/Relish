import { UpdateNotice } from "../UpdateNotice";
// Import only the two weights used, so the other 16 font files stay out of the app.
import { DancingScript_600SemiBold } from "@expo-google-fonts/dancing-script/600SemiBold";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { useFonts } from "expo-font";
import { report_crash } from "../crashReporting";
import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { ActivityIndicator, useColorScheme, View } from "react-native";
import { AppProvider, useApp } from "../AppContext";
import { CameraProvider } from "../camera/CameraProvider";
import { TimerAlertTaps } from "../cook/TimerAlertTaps";
import { OnboardingTour } from "../onboarding/OnboardingTour";
import { OnboardingProvider, useOnboarding } from "../onboarding/OnboardingProvider";
import { PreferencesProvider, usePreferences } from "../settings/PreferencesProvider";
import { TipsProvider } from "../tips/TipsProvider";
import { AppErrorScreen } from "../ui/AppErrorScreen";
import { close_all_sheets } from "../ui/sheetStack";
import { theme_for, ThemeProvider, useTheme } from "../ui/theme";

/** Light or dark: the person's choice in Settings, or the phone's own setting ("Match phone", the default); and the
 * button colour they chose (coral or blue). */
function Themed({ children }: { children: ReactNode }) {
  const phone = useColorScheme();
  const { values } = usePreferences();
  const scheme = values.appearance === "system" ? (phone === "light" ? "light" : "dark") : values.appearance;
  const background = theme_for(scheme).colors.background;
  // The window behind the app matches, so there's no flash of the wrong colour when screens change.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(background).catch(() => {});
  }, [background]);
  return (
    <ThemeProvider scheme={scheme} accent={values.accent}>
      <StatusBar style={scheme === "light" ? "dark" : "light"} />
      {children}
      <UpdateNotice />
    </ThemeProvider>
  );
}

/** A sheet left open on a screen that's been navigated away from would stay behind as an invisible window holding focus
 * (no keyboard, no back gesture, no later sheets), so every open sheet closes when the screen changes. */
function CloseSheetsOnNavigation() {
  const path = usePathname();
  const first = useRef(true);
  // A layout effect, placed before the screens: it runs before a sheet on the new screen registers, so only the old ones close.
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    close_all_sheets();
  }, [path]);
  return null;
}

function Screens() {
  const { user, ready } = useApp();
  const onboarding = useOnboarding();
  const toured = onboarding.values.done;
  const { colors } = useTheme();
  // If the fonts fail to load, the app still works with the phone's own font.
  const [fontsLoaded, fontError] = useFonts({ DancingScript_600SemiBold, Fraunces_500Medium, Fraunces_600SemiBold });
  if (!ready || !onboarding.loaded || (!fontsLoaded && !fontError)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center" }}>
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading" />
      </View>
    );
  }
  // The first-launch tour stands in for the whole app until it's finished, so the app never opens on another screen.
  if (!toured) return <OnboardingTour />;
  const header = {
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.text,
    contentStyle: { backgroundColor: colors.background },
  };
  return (
    <CameraProvider>
      <CloseSheetsOnNavigation />
      <Stack screenOptions={header}>
        {/* People must be signed in before their first photo. */}
        <Stack.Protected guard={Boolean(user)}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          {/* The recipe slides up from the bottom, like the camera. */}
          <Stack.Screen
            name="recipe"
            options={{ headerShown: false, presentation: "modal", animation: "slide_from_bottom", gestureEnabled: true }}
          />
          {/* Cooking mode draws its own close button and title. */}
          <Stack.Screen name="cook" options={{ headerShown: false }} />
          {/* "Report this recipe" slides up over the recipe as its own screen (a pop-up there didn't show on some phones). */}
          <Stack.Screen name="report" options={{ headerShown: false, presentation: "modal", animation: "slide_from_bottom" }} />
          {/* Standalone routes for the meal plan, shopping list and pantry. */}
          <Stack.Screen name="plan" options={{ title: "Meal plan" }} />
          <Stack.Screen name="shopping" options={{ title: "Shopping list" }} />
          <Stack.Screen name="pantry" options={{ title: "Pantry" }} />
          <Stack.Screen name="log-entry" options={{ title: "Log entry" }} />
          <Stack.Screen name="my-recipe" options={{ title: "Your recipe" }} />
          <Stack.Screen name="settings/[category]" options={{ headerShown: false }} />
          <Stack.Screen name="feedback/[kind]" options={{ headerShown: false }} />
          {/* The paywall draws its own close button. */}
          <Stack.Screen name="upgrade" options={{ headerShown: false, presentation: "modal" }} />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      <TimerAlertTaps />
    </CameraProvider>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <OnboardingProvider>
        <PreferencesProvider>
          <Themed>
            <TipsProvider>
              <Screens />
            </TipsProvider>
          </Themed>
        </PreferencesProvider>
      </OnboardingProvider>
    </AppProvider>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    void report_crash(error, "screen");
  }, [error]);
  return <AppErrorScreen retry={retry} />;
}
