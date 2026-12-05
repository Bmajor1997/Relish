// "Create a recipe": choose a meal or a cocktail, describe it, and Relish writes it with AI. The exact AI credit cost
// comes from the server and is asked about first; nothing is spent until the person says yes. The recipe then opens in
// the editor to review, change and save to their Kitchen. Opened from Explore (including when a search finds nothing).
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { new_request_id } from "../feedback/feedback";
import { start_editing } from "../recipes/editorSession";
import type { CreditBalance, Kind } from "../recipes/types";
import { can_create, create_question, credit_summary, credits_explainer } from "../settings/credits";
import { SettingsScreen } from "../settings/SettingsUI";
import { Button, Chip, Notice, useTheme } from "../ui/theme";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/explore"));
export const MAX_DESCRIPTION = 400;

export default function CreateRecipeScreen() {
  const { colors, type } = useTheme();
  const { api } = useApp();
  const params = useLocalSearchParams<{ kind?: string; describe?: string }>();
  const [kind, set_kind] = useState<Kind>(params.kind === "cocktail" ? "cocktail" : "meal");
  const [description, set_description] = useState(typeof params.describe === "string" ? params.describe.slice(0, MAX_DESCRIPTION) : "");
  const [credits, set_credits] = useState<CreditBalance | null>(null);
  const [credits_state, set_credits_state] = useState<"loading" | "ready" | "unavailable">("loading");
  const [step, set_step] = useState<"describe" | "confirm" | "creating">("describe");
  const [problem, set_problem] = useState<string | null>(null);
  // One key per attempt: a retry of the same description (after a dropped connection) is never charged twice.
  const request_key = useRef(new_request_id());
  const creating = useRef(false);
  const cancel_request = useRef<AbortController | null>(null);
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
      cancel_request.current?.abort();
    },
    [],
  );

  const fetch_credits = useCallback(() => {
    api.credits().then(
      (next) => {
        if (!open.current) return;
        set_credits(next);
        set_credits_state("ready");
      },
      () => {
        if (open.current) set_credits_state("unavailable");
      },
    );
  }, [api]);
  useEffect(fetch_credits, [fetch_credits]);
  const load_credits = () => {
    set_credits_state("loading");
    fetch_credits();
  };

  // A changed description or kind is a new recipe, so it gets a new key.
  const change = (update: () => void) => {
    update();
    set_problem(null);
    if (step === "confirm") set_step("describe");
    request_key.current = new_request_id();
  };

  const trimmed = description.trim();
  function ask() {
    set_problem(null);
    if (trimmed.length < 3) return set_problem("Describe the meal or cocktail you want in a few words.");
    if (!credits) return set_problem("Your AI credit balance couldn't be checked. Check your connection and try again.");
    const allowed = can_create(kind, credits);
    if (!allowed.ok) return set_problem(allowed.reason);
    set_step("confirm");
  }

  async function create() {
    if (creating.current) return;
    creating.current = true;
    set_step("creating");
    set_problem(null);
    const controller = new AbortController();
    cancel_request.current = controller;
    try {
      const made = await api.create_recipe({ kind, description: trimmed, request_key: request_key.current }, { signal: controller.signal });
      if (!open.current || controller.signal.aborted) return;
      if (made.credits) set_credits(made.credits);
      // A new attempt from here on needs its own key; this one is done.
      request_key.current = new_request_id();
      start_editing({ mode: "created", kind, original: made.recipe, ai: true });
      router.replace("/edit-recipe");
    } catch (error) {
      if (!open.current) return;
      set_step("describe");
      if (error instanceof ApiError && error.code === "CANCELLED") set_problem("Cancelled. No AI credits were used.");
      else if (error instanceof ApiError && error.noCredits) {
        set_problem(error.message);
        load_credits();
      } else if (error instanceof ApiError && error.code === "CREATE_IN_PROGRESS") set_problem(error.message);
      else
        set_problem(
          `${error instanceof ApiError ? error.message : "Couldn't create the recipe."} No AI credits were used. You can try again.`,
        );
    } finally {
      creating.current = false;
      cancel_request.current = null;
    }
  }

  const summary = credits ? credit_summary(credits) : null;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SettingsScreen title="Create a recipe" back back_label="Explore" on_back={leave}>
        <View style={{ gap: 12 }}>
          <Text style={type.body}>
            {"Describe what you'd like to make, and Relish writes the recipe with AI. You can change anything before you save it."}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Meal or cocktail" style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Chip label="Meal" selected={kind === "meal"} onPress={() => change(() => set_kind("meal"))} />
            <Chip label="Cocktail" selected={kind === "cocktail"} onPress={() => change(() => set_kind("cocktail"))} />
          </View>
          <TextInput
            accessibilityLabel={kind === "cocktail" ? "Describe the cocktail" : "Describe the meal"}
            placeholder={kind === "cocktail" ? "A smoky mezcal sour with pineapple" : "A weeknight chickpea curry with spinach"}
            placeholderTextColor={colors.muted}
            value={description}
            maxLength={MAX_DESCRIPTION}
            editable={step !== "creating"}
            multiline
            textAlignVertical="top"
            onChangeText={(value) => change(() => set_description(value))}
            style={{
              minHeight: 110,
              borderWidth: 1,
              borderRadius: 14,
              padding: 14,
              fontSize: 16,
              color: colors.text,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          />
          <View accessible accessibilityLiveRegion="polite">
            {credits_state === "loading" && <Text style={type.muted}>Checking your AI credits…</Text>}
            {credits_state === "unavailable" && <Text style={type.muted}>{"Your AI credit balance couldn't be checked."}</Text>}
            {summary && <Text style={type.muted}>{`${summary.headline}. ${summary.detail}`}</Text>}
          </View>
          {credits_state === "unavailable" && <Button label="Check AI credits again" variant="secondary" onPress={load_credits} />}

          {problem && <Notice tone="error">{problem}</Notice>}
          {step === "describe" && (
            <>
              <Button
                label={kind === "cocktail" ? "Create this cocktail" : "Create this meal"}
                disabled={credits_state === "loading"}
                onPress={ask}
              />
              {credits && !credits.premium && credits.allowance === 0 && (
                <Button
                  label="See Premium"
                  variant="secondary"
                  onPress={() => router.push({ pathname: "/upgrade", params: { reason: "intro" } })}
                />
              )}
            </>
          )}
          {step === "confirm" && credits && (
            <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
              <Text style={type.body}>{create_question(kind, credits)}</Text>
              <Button label={kind === "cocktail" ? "Create cocktail" : "Create meal"} onPress={() => void create()} />
              <Button label="Not now" variant="secondary" onPress={() => set_step("describe")} />
            </View>
          )}
          {step === "creating" && (
            <View style={{ gap: 8, alignItems: "flex-start" }} accessibilityLiveRegion="polite">
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <ActivityIndicator color={colors.muted} />
                <Text style={type.body}>Creating your recipe… This can take up to a minute.</Text>
              </View>
              <Button label="Cancel" variant="secondary" onPress={() => cancel_request.current?.abort()} />
            </View>
          )}
          <Text style={type.muted}>{credits_explainer(credits)}</Text>
        </View>
      </SettingsScreen>
    </KeyboardAvoidingView>
  );
}
