import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Image, Keyboard, Linking, Platform, Pressable, StyleSheet, Text, TextInput } from "react-native";
import { firebase, firebaseConfigured, sign_in_problem, test_mode_available } from "../auth/firebase";
import { legal_page_urls } from "../settings/legalLinks";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { start_offer } from "../paywall/plans";
import { PillButton } from "../ui/PillButton";
import { StartScreen } from "../ui/StartScreen";
import { Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

// Google's own four-colour "G", as its sign-in branding guidelines ask for.
const GOOGLE_G = require("../../assets/google-g.png");

/**
 * The moving-photo screen hosts Google, Apple and email sign-in. Email expands into a form on the same screen.
 */
export default function SignIn() {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  // The three choices first; Log in and Create account open the email form.
  const [step, set_step] = useState<"choose" | "sign-in" | "create">("choose");
  const choosing = step === "choose";
  const creating = step === "create";
  const [email, set_email] = useState("");
  const [password, set_password] = useState("");
  const [busy, set_busy] = useState(false);
  const [message, set_message] = useState<{ text: string; tone: "muted" | "error" } | null>(null);
  const [provider_busy, set_provider_busy] = useState<"google" | "apple" | null>(null);
  const [apple, set_apple] = useState(false);
  useEffect(() => {
    void firebase.apple_available().then(set_apple);
  }, []);

  // Google and Apple create the account the first time and sign in after that, so they work in both modes.
  async function continue_with(provider: "google" | "apple") {
    set_provider_busy(provider);
    set_message(null);
    try {
      if (provider === "google") await firebase.sign_in_with_google();
      else await firebase.sign_in_with_apple();
    } catch (error) {
      const text = sign_in_problem(error);
      if (text) set_message({ text, tone: "error" });
    } finally {
      set_provider_busy(null);
    }
  }

  async function submit() {
    if (creating && password.length < 8) return set_message({ text: "Use a password with at least 8 characters.", tone: "error" });
    set_busy(true);
    set_message(null);
    try {
      if (creating) await firebase.create_account(email, password);
      else await firebase.sign_in(email, password);
    } catch (error) {
      set_message({ text: sign_in_problem(error), tone: "error" });
    } finally {
      set_busy(false);
    }
  }

  async function reset() {
    if (!email.trim()) return set_message({ text: "Enter your email first, then tap Forgot password.", tone: "error" });
    try {
      await firebase.reset_password(email);
    } catch {
      // Same message either way, so this screen can't be used to find out who has an account.
    }
    set_message({ text: "If there's an account for that email, a reset link is on its way.", tone: "muted" });
  }

  // Someone who chose "I already have an account", or who signed out, is offered Log in first.
  const returning = useOnboarding().values.entry === "sign-in";
  const pages = legal_page_urls(process.env.EXPO_PUBLIC_API_BASE_URL);
  const open_form = (next: "sign-in" | "create") => {
    Keyboard.dismiss();
    set_step(next);
    set_password("");
    set_message(null);
  };

  const subtitle = choosing
    ? returning
      ? "Welcome back. Log in to see your saved recipes."
      : "Discover meals, explore cocktails, and turn your cravings into recipes."
    : creating
      ? "Use your email and a password with at least 8 characters."
      : "Log in to your Revel account.";

  return (
    <StartScreen
      heading={choosing ? undefined : creating ? "Create your account" : "Log in with email"}
      subtitle={subtitle}
      footer={
        <>
          {choosing && <Text style={styles.reassure}>{start_offer(returning)}</Text>}
          {pages && (
            <Text style={styles.legal}>
              {"By continuing, you agree to the "}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void Linking.openURL(pages.terms).catch(() => {})}>
                Terms
              </Text>
              {" and "}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void Linking.openURL(pages.privacy).catch(() => {})}>
                Privacy Policy
              </Text>
              .
            </Text>
          )}
        </>
      }
    >
      {choosing ? (
        <>
          {!firebaseConfigured && (
            <Notice tone="error">{"Sign-in isn't set up in this build yet. Add the Firebase settings to apps/mobile/.env."}</Notice>
          )}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          {test_mode_available && <PillButton label="Continue in test mode" variant="outline" onPress={() => firebase.start_test_mode()} />}
          {Platform.OS !== "web" && (
            <PillButton
              label={provider_busy === "google" ? "Opening…" : "Continue with Google"}
              variant="filled"
              icon={<Image source={GOOGLE_G} style={styles.googleG} accessible={false} />}
              disabled={provider_busy !== null}
              onPress={() => void continue_with("google")}
            />
          )}
          {apple && (
            <PillButton
              label={provider_busy === "apple" ? "Opening…" : "Continue with Apple"}
              variant="outline"
              icon={<Ionicons name="logo-apple" size={20} color={colors.text} />}
              disabled={provider_busy !== null}
              onPress={() => void continue_with("apple")}
            />
          )}
          <PillButton
            label={returning ? "Log in with email" : "Continue with email"}
            variant="accent"
            disabled={provider_busy !== null}
            onPress={() => open_form(returning ? "sign-in" : "create")}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={returning ? "Create account" : "Log in"}
            accessibilityHint={returning ? "For people who are new to Revel" : "For people who already have an account"}
            hitSlop={8}
            disabled={provider_busy !== null}
            onPress={() => open_form(returning ? "create" : "sign-in")}
            style={styles.textLink}
          >
            <Text style={styles.linkMuted}>
              {returning ? "New to Revel? " : "Already have an account? "}
              <Text style={styles.linkStrong}>{returning ? "Create account" : "Log in"}</Text>
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to sign-in options"
            hitSlop={12}
            onPress={() => {
              Keyboard.dismiss();
              set_step("choose");
              set_password("");
              set_message(null);
            }}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={set_email}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email"
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={set_password}
            secureTextEntry
            autoComplete={creating ? "new-password" : "current-password"}
            textContentType={creating ? "newPassword" : "password"}
            accessibilityLabel="Password"
            onSubmitEditing={() => {
              if (!busy && email && password) void submit();
            }}
          />
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <PillButton
            label={busy ? "One moment…" : creating ? "Create account" : "Log in"}
            variant="filled"
            disabled={busy || !email || !password}
            onPress={() => void submit()}
          />
          {!creating && (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void reset()} style={styles.textLink}>
              <Text style={styles.linkMuted}>
                Forgot password? <Text style={styles.linkStrong}>Reset it</Text>
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={creating ? "Log in instead" : "Create account instead"}
            hitSlop={8}
            onPress={() => open_form(creating ? "sign-in" : "create")}
            style={styles.textLink}
          >
            <Text style={styles.linkMuted}>
              {creating ? "Already have an account? " : "New to Revel? "}
              <Text style={styles.linkStrong}>{creating ? "Log in" : "Create account"}</Text>
            </Text>
          </Pressable>
        </>
      )}
    </StartScreen>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    reassure: { color: colors.muted, fontSize: 13, textAlign: "center" },
    legal: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 12 },
    legalLink: { color: colors.text, fontWeight: "600" },
    back: { width: 44, height: 44, justifyContent: "center", marginBottom: 8, marginLeft: -6 },
    googleG: { width: 20, height: 20 },
    textLink: { alignSelf: "center", marginTop: 18, minHeight: 32, justifyContent: "center" },
    linkMuted: { color: colors.muted, fontSize: 15 },
    linkStrong: { color: colors.text, fontWeight: "600" },
    label: { color: colors.text, fontSize: 15, fontWeight: "600", marginTop: 16, marginBottom: 6 },
    input: {
      minHeight: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      color: colors.text,
      fontSize: 16,
      paddingHorizontal: 14,
    },
  });
