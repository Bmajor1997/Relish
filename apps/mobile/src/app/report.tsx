import Constants from "expo-constants";
// "Report this recipe": pick a reason, add details if you like, and send. Opened from the recipe screen
// (recipes/ReportRecipe.tsx), which hands over the recipe as the person saw it (recipes/reportDraft.ts).
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { findNodeHandle, AccessibilityInfo, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { new_request_id } from "../feedback/feedback";
import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason, report_text } from "../feedback/recipeReport";
import { mark_report_sent, report_subject } from "../recipes/reportDraft";
import { SettingsScreen } from "../settings/SettingsUI";
import { Button, Notice, useTheme } from "../ui/theme";

const back_to_recipe = () => (router.canGoBack() ? router.back() : router.replace("/"));

export default function ReportScreen() {
  const { colors, type } = useTheme();
  const { api } = useApp();
  // Read once: the recipe screen set it just before opening this one.
  const [subject] = useState(report_subject);
  const [reason, set_reason] = useState<ReportReason | null>(null);
  const [details, set_details] = useState("");
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  // One reference per report, so a retry after a dropped connection is never saved twice.
  const request_id = useRef(new_request_id());
  // Someone can leave (the back control, Android's back) while a report is still sending. When it finishes, only a
  // report screen that is still open goes back, so it never closes the recipe or a screen opened since.
  const open = useRef(true);
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const id = findNodeHandle(heading.current);
    if (id) AccessibilityInfo.setAccessibilityFocus(id);
    else AccessibilityInfo.announceForAccessibility("Report this. Choose a reason.");
  }, []);
  useEffect(() => {
    if (problem) AccessibilityInfo.announceForAccessibility(problem);
  }, [problem]);
  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );

  if (!subject)
    return (
      <SettingsScreen title="Report this recipe" back back_label="Recipe" on_back={back_to_recipe}>
        <Text style={type.body}>Open a recipe, then tap Report this recipe at the bottom of it.</Text>
      </SettingsScreen>
    );
  const reported = subject;
  const recipe_title = reported.recipe?.title;
  // A result about a recipe (its nutrition) names both, so the team can check it.
  const name = recipe_title && reported.result ? `${reported.dish} for ${recipe_title}` : (recipe_title ?? reported.dish);

  function change(update: () => void) {
    update();
    set_problem(null);
    // Changed answers are a new report, so they get a new reference.
    request_id.current = new_request_id();
  }

  async function send() {
    if (busy) return;
    if (!reason) {
      set_problem("Choose why you're reporting this.");
      return;
    }
    set_busy(true);
    set_problem(null);
    try {
      const app_version = Constants.expoConfig?.version ?? "unknown";
      const { description } = report_text({
        reason,
        details,
        ...reported,
        dish: name,
        app_version,
        matched_dish: reported.recipe && !reported.result ? reported.dish : undefined,
      });
      await api.send_feedback({
        kind: "bug",
        title: ("AI content report: " + name).slice(0, 120),
        description,
        request_id: request_id.current,
        report: reason,
      });
      mark_report_sent(reported);
      AccessibilityInfo.announceForAccessibility("Thank you. Report received.");
      if (open.current) back_to_recipe();
    } catch (failure) {
      // Their answers stay, so they can try again without starting over.
      if (open.current) set_problem(failure instanceof ApiError ? failure.message : "Your report couldn't be sent. Please try again.");
    } finally {
      if (open.current) set_busy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SettingsScreen
        title={reported.result ? "Report this" : "Report this recipe"}
        back
        back_label={reported.result ? "Back" : "Recipe"}
        on_back={back_to_recipe}
      >
        <View style={{ gap: 12 }}>
          {/* The title on the recipe screen (its version, e.g. "Vegetarian Larb"), not the lowercase dish key. */}
          <Text ref={heading} accessibilityRole="header" style={type.body}>
            {name}
          </Text>
          <Text style={type.muted}>
            The team receives up to 5,000 characters including the displayed result or shared image reference, reason, note, app version,
            account ID and time. Your original photo and question are not attached.
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Why are you reporting this?" style={{ gap: 4 }}>
            {REPORT_REASONS.map((option) => {
              const checked = reason === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked }}
                  onPress={() => change(() => set_reason(option.value))}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
                >
                  <Ionicons
                    name={checked ? "radio-button-on" : "radio-button-off"}
                    size={24}
                    color={checked ? colors.accentInk : colors.muted}
                    accessible={false}
                  />
                  <Text style={[type.body, { flex: 1 }]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            accessibilityLabel="Details (optional)"
            accessibilityHint={`Up to ${MAX_REPORT_DETAILS} characters`}
            placeholder="Details (optional)"
            placeholderTextColor={colors.muted}
            value={details}
            maxLength={MAX_REPORT_DETAILS}
            editable={!busy}
            multiline
            textAlignVertical="top"
            onChangeText={(value) => change(() => set_details(value))}
            style={{
              minHeight: 100,
              borderWidth: 1,
              borderRadius: 14,
              padding: 16,
              fontSize: 16,
              color: colors.text,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          />
          {problem ? <Notice tone="error">{problem}</Notice> : null}
          <Button label="Send report" busy={busy} onPress={() => void send()} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={back_to_recipe} />
        </View>
      </SettingsScreen>
    </KeyboardAvoidingView>
  );
}
