// The recipe editor screen. Opened to review a recipe just created with AI, to make a personal copy of a Relish recipe
// (another protein, another spirit), or to change one of the person's own. It saves to their Kitchen only: Relish's
// catalog never changes. A copy can also send the change to the Relish team as a suggestion, which is separate from
// saving and changes nothing by itself.
import { router } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { new_request_id } from "../feedback/feedback";
import { report_text } from "../feedback/recipeReport";
import { FREE_SAVED_RECIPES } from "../paywall/plans";
import { editing_session } from "../recipes/editorSession";
import {
  catalog_title_problem,
  copy_title,
  draft_from_recipe,
  personal_marker,
  recipe_from_draft,
  suggestion_details,
  type RecipeDraft,
} from "../recipes/personalRecipe";
import { RecipeEditor } from "../recipes/RecipeEditor";
import type { Kind, Recipe } from "../recipes/types";
import { SavedLimitError, SavedTitleTakenError } from "../saved/savedRecipes";
import { saved_as_current } from "../saved/savedCover";
import { SettingsScreen } from "../settings/SettingsUI";
import { Button, Notice, useTheme } from "../ui/theme";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

const HEADINGS = { created: "Review your recipe", copy: "Make your own copy", edit: "Edit your recipe" } as const;

export default function EditRecipeScreen() {
  const { type } = useTheme();
  const { api, saved, set_current } = useApp();
  // Read once: the screen that opened this one set it just before.
  const [session] = useState(editing_session);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const saving = useRef(false);

  if (!session)
    return (
      <SettingsScreen title="Edit recipe" back back_label="Recipe" on_back={leave}>
        <Text style={type.body}>Open a recipe, then tap Make your own copy or Edit recipe.</Text>
      </SettingsScreen>
    );
  const { mode, kind, original } = session;
  const initial = draft_from_recipe(kind, original, mode === "copy" ? { title: copy_title(original.title) } : {});

  async function save(draft: RecipeDraft) {
    if (saving.current) return;
    saving.current = true;
    set_busy(true);
    set_problem(null);
    try {
      const recipe = recipe_from_draft(draft, original);
      const clash = catalog_title_problem(kind, recipe.title);
      if (clash) throw new Error(clash);
      const origin = mode === "edit" ? (session!.personal?.origin ?? "copy") : mode === "created" ? "created" : "copy";
      // An edit is compared with the recipe it started from, so labels stay marked once anything changed.
      const marker = personal_marker(origin, original, recipe);
      const personal = mode === "edit" && session!.personal?.edited ? { ...marker, edited: true } : marker;
      const premium = (await api.allowance()).premium;
      const entry = await saved.save_personal({
        id: mode === "edit" ? session!.saved_id : null,
        kind,
        recipe,
        personal:
          mode === "edit" && session!.personal?.source_title ? { ...personal, source_title: session!.personal.source_title } : personal,
        ai: session!.ai,
        bundled_id: session!.bundled_id,
        image_url: session!.image_url,
        limit: premium ? undefined : FREE_SAVED_RECIPES,
      });
      set_current(await saved_as_current(entry));
      // The editor is replaced by the saved recipe, so Back goes to where the person started.
      router.replace("/recipe");
    } catch (error) {
      if (error instanceof SavedLimitError) router.push({ pathname: "/upgrade", params: { reason: "saved" } });
      else if (error instanceof ApiError) set_problem("Couldn't check your plan to save this recipe. Please try again.");
      else if (error instanceof SavedTitleTakenError) set_problem(error.message);
      else set_problem((error as Error).message || "Couldn't save your recipe. Please try again.");
    } finally {
      saving.current = false;
      set_busy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SettingsScreen title={HEADINGS[mode]} back back_label="Recipe" on_back={leave}>
        <View style={{ gap: 12 }}>
          {mode === "created" && (
            <Notice>
              Made with AI from your description. Check every ingredient, amount and allergen, change anything you like, then save it to
              your Kitchen.
            </Notice>
          )}
          {mode === "copy" && (
            <Notice>{`Your own copy of ${original.title}. Change the protein, the spirit or anything else: it saves to your Kitchen only, and Relish's recipe stays as it is.`}</Notice>
          )}
          {mode === "edit" && <Notice>Changes save to your Kitchen only.</Notice>}
          <Text style={type.muted}>
            {
              "Allergens and diet labels are worked out again from your ingredients when you save. Relish hasn't checked your changes, so check every label before you cook or serve it."
            }
          </Text>
          <RecipeEditor
            initial={initial}
            save_label={mode === "created" ? "Save to Kitchen" : mode === "copy" ? "Save my copy" : "Save changes"}
            busy={busy}
            problem={problem}
            on_save={(draft) => void save(draft)}
            on_cancel={leave}
            footer={mode === "copy" ? (draft) => <Suggestion kind={kind} original={original} draft={draft} /> : undefined}
          />
        </View>
      </SettingsScreen>
    </KeyboardAvoidingView>
  );
}

/**
 * "Suggest a change to Relish": sends the person's note to the Relish team through recipe feedback. It's separate
 * from saving their copy; Relish's recipe only changes if the team decides to change it.
 */
function Suggestion({ kind, original, draft }: { kind: Kind; original: Recipe; draft: RecipeDraft }) {
  const { colors, type } = useTheme();
  const { api } = useApp();
  const [note, set_note] = useState("");
  const [busy, set_busy] = useState(false);
  const [sent, set_sent] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const request_id = useRef(new_request_id());
  async function send() {
    if (busy || !note.trim()) {
      if (!note.trim()) set_problem("Say what you'd change in Relish's recipe.");
      return;
    }
    set_busy(true);
    set_problem(null);
    try {
      // The copy as it is in the editor now; an unfinished row is left out rather than stopping the suggestion.
      const details = suggestion_details(original, recipe_from_draft(draft, original), note);
      const { title, description } = report_text({ reason: "suggestion", dish: original.title, kind, details, recipe: original });
      await api.send_feedback({
        kind: "bug",
        title: title.replace("Recipe report:", "Recipe suggestion:"),
        description,
        request_id: request_id.current,
        report: "suggestion",
      });
      set_sent(true);
    } catch (error) {
      set_problem(error instanceof ApiError ? error.message : "Your suggestion couldn't be sent. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <Text style={type.heading} accessibilityRole="header">
        Suggest a change to Relish
      </Text>
      <Text style={type.muted}>
        {
          "Optional, and separate from your copy. This sends a note to the Relish team to review. It doesn't save your copy or change Relish's recipe."
        }
      </Text>
      {sent ? (
        <Notice>Thanks. The Relish team will review your suggestion.</Notice>
      ) : (
        <>
          <TextInput
            accessibilityLabel="Your suggestion for Relish's recipe"
            placeholder="What would you change, and why?"
            placeholderTextColor={colors.muted}
            value={note}
            maxLength={1000}
            multiline
            textAlignVertical="top"
            onChangeText={(value) => {
              set_note(value);
              set_problem(null);
              request_id.current = new_request_id();
            }}
            style={{
              minHeight: 88,
              borderWidth: 1,
              borderRadius: 12,
              padding: 12,
              fontSize: 16,
              color: colors.text,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          />
          {problem && <Notice tone="error">{problem}</Notice>}
          <Button label="Send suggestion to Relish" variant="secondary" busy={busy} onPress={() => void send()} />
        </>
      )}
    </View>
  );
}
