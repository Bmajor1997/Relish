import { UndoHost } from "../ui/UndoBar";
// The recipe sheet. It slides up as soon as a photo is sent, shows "Finding your recipe…", then the closest match
// with a CREME-style cover photo from the shared library, the other matches to switch between, diet versions and Save.
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import * as Sharing from "expo-sharing";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type CurrentRecipe, useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { useCamera } from "../camera/CameraProvider";
import { diets_for_kind } from "../onboarding/onboarding";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { FREE_OWN_RECIPES, FREE_SAVED_RECIPES } from "../paywall/plans";
import { bundled_photo_uri, bundled_recipe, bundled_version, find_bundled_dish } from "../recipes/bundled";
import type { CollectionDish } from "../recipes/collectionPhotos";
import { related_dishes } from "../recipes/related";
import { RelatedRecipes } from "../recipes/RelatedRecipes";
import { useOpenRelatedRecipe } from "../recipes/useOpenRelatedRecipe";
import { bundled_diet_profile } from "../recipes/dietProfile";
import { diet_profile } from "../recipes/diets";
import { format_ingredient, format_minutes, recipe_as_text, serve_line, total_time_line } from "../recipes/format";
import { scale_amount } from "../recipes/scale";
import { step_amounts_note } from "../recipes/stepAmounts";
import { ingredients_heading, METHOD_HAS_AMOUNTS } from "../recipes/servingInfo";
import { ReportRecipe } from "../recipes/ReportRecipe";
import { curated_version } from "../recipes/curatedVersions";
import { record_viewed } from "../recipes/recentItems";
import { type Addition, additions_for, plan_from_allowance, version_needs_premium } from "../recipes/premiumVersions";
import { useRecipePlanActions } from "../planner/RecipePlanActions";
import { NutritionPanel } from "../recipes/NutritionPanel";
import { AddToLog } from "../log/AddToLog";
import { logged_diet } from "../log/portionLog";
import { recipe_notice } from "../recipes/recipeNotice";
import { RateRecipe } from "../recipes/RateRecipe";
import { DIETS, type Diet, type Guess, type Kind, NO_IMAGE, type Recipe } from "../recipes/types";
import { useDishImage } from "../recipes/useDishImage";
import { usePreferences } from "../settings/PreferencesProvider";
import { OwnRecipeLimitError, SavedLimitError } from "../saved/savedRecipes";
import { STORE_URL } from "../settings/legalLinks";
import { OwnRecipeCover } from "../saved/OwnRecipeCover";
import { RecipeCover } from "../ui/RecipeCover";
import { FocusedCover } from "../ui/FocusedCover";
import { Button, Chip, fonts, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useStoreReviewPrompt } from "../review/useStoreReviewPrompt";
import { dish_by_id } from "../recipes/dishById";
import { recipe_badges } from "../health/badges";
import { drink_line, standard_drinks } from "../health/drinks";
import { health_facts, known } from "../health/facts";
import { RecipeBadges } from "../health/HealthBadges";
import { lighter_detail } from "../health/lighter";
import { glance_line } from "../health/glance";
import { GLANCE_HINT } from "../health/copy";
import { make_it_chips, type MakeItChip } from "../recipes/makeIt";
import { DietAllergens } from "../recipes/DietAllergens";
import { MakeItRow } from "../recipes/MakeItRow";
import { header_shown, RecipeHeader } from "../recipes/RecipeHeader";
import { FadeOnChange } from "../ui/FadeOnChange";
import { pressed_style } from "../ui/pressed";
import { serif } from "../ui/serif";
import { shape } from "../ui/shape";
import { bundled_lighter } from "../health/lighterVersion";
import { useHealthSettings } from "../health/useHealth";

type Ready = Extract<CurrentRecipe, { status: "ready" }>;

export default function RecipeScreen() {
  const { current: global_current, set_current, recipe_requests } = useApp();
  // Keep this route's view mounted while a related recipe uses the shared current recipe.
  // Returning by the close button, Android Back or iOS gesture restores the original snapshot.
  const parent = useRef<Ready | null>(null);
  const returning = useRef(false);
  const set_current_ref = useRef(set_current);
  useEffect(() => {
    set_current_ref.current = set_current;
  }, [set_current]);
  const [frozen, set_frozen] = useState<Ready | null>(null);
  const open_related = useOpenRelatedRecipe(() => {
    const source = global_current?.status === "ready" ? global_current : null;
    if (source) {
      parent.current = source;
      set_frozen(source);
    }
  });
  useFocusEffect(
    useCallback(() => {
      if (returning.current && parent.current) {
        set_current_ref.current(parent.current);
        parent.current = null;
        returning.current = false;
        set_frozen(null);
      }
      return () => {
        recipe_requests.invalidate();
        if (parent.current) returning.current = true;
      };
    }, [recipe_requests]),
  );
  const current = frozen ?? global_current;
  const previous = current?.status === "ai-offer" && current.previous?.status === "ready" ? current.previous : null;
  const ready = current?.status === "ready" ? current : previous;
  return (
    <>
      {ready && (
        <View
          style={previous ? { display: "none" } : { flex: 1 }}
          accessibilityElementsHidden={!!previous}
          importantForAccessibility={previous ? "no-hide-descendants" : "auto"}
        >
          <RecipeView
            current={ready}
            on_open_related={(dish) => {
              if (parent.current) return;
              void open_related(dish);
            }}
          />
        </View>
      )}
      {current?.status === "ai-offer" && (
        // A new set of names (a typed correction) is a new question, so nothing chosen for the last one carries over.
        <AiOffer key={`${current.kind}|${current.guesses.map((g) => g.name).join("|")}`} current={current} />
      )}
      {current?.status === "problem" && <Problem message={current.message} source={current.source ?? "photo"} />}
      {(!current || current.status === "loading") && <Finding photo={current?.status === "loading" ? current.photo : undefined} />}
    </>
  );
}

/**
 * A photo of a dish Recipeak doesn't have. Nothing more is made unless the person says yes: then the server writes a
 * recipe, checks it a second time, makes its photo, and keeps both, so the next person gets them straight away.
 */
function AiOffer({ current }: { current: Extract<CurrentRecipe, { status: "ai-offer" }> }) {
  const { api, set_current, recipe_requests } = useApp();
  const { photosLeft, refresh_allowance } = useCamera();
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [busy, set_busy] = useState(false);
  // Set at once (state waits for the next render), so a second tap can never send a second request.
  const making = useRef(false);
  const [problem, set_problem] = useState<string | null>(null);
  // The other guesses: ones Recipeak has open their own recipe; the rest can be chosen for the AI recipe instead.
  const in_library = current.guesses.map((g) => find_bundled_dish(current.kind, g.name));
  const unknown = current.guesses.map((_, i) => i).filter((i) => !in_library[i]);
  const [target, set_target] = useState(unknown[0] ?? 0);
  const name = current.guesses[target].name;
  const what = current.kind === "cocktail" ? "drink" : "meal";

  async function make() {
    if (making.current) return;
    making.current = true;
    set_busy(true);
    set_problem(null);
    const active = recipe_requests.begin();
    try {
      const made = await api.recipe(name, current.kind, undefined, { correction: Boolean(current.correction), signal: active.signal });
      if (!active()) return;
      if (current.correction) refresh_allowance();
      set_current({
        status: "ready",
        kind: current.kind,
        recipe: made.recipe,
        guesses: current.guesses,
        selected: target,
        image: made.image,
        localPhoto: null,
        savedId: null,
        ai: true,
        ...(made.checked !== false ? {} : { uncheckedRecipe: made.recipe }),
      });
    } catch (error) {
      if (!active()) return;
      if (error instanceof ApiError && error.needsUpgrade) {
        router.push({ pathname: "/upgrade", params: { reason: error.upgradeReason } });
      } else {
        set_problem(error instanceof ApiError ? error.message : "Couldn't make that recipe. Please try again.");
      }
    } finally {
      making.current = false;
      set_busy(false);
      if (active() && current.correction) refresh_allowance();
    }
  }

  async function open_library(index: number) {
    const dish = in_library[index];
    const recipe = dish && bundled_recipe(dish);
    if (!dish || !recipe || busy) return;
    const active = recipe_requests.begin();
    const localPhoto = await bundled_photo_uri(dish);
    if (!active()) return;
    set_current({
      status: "ready",
      kind: current.kind,
      recipe,
      guesses: current.guesses,
      selected: index,
      image: NO_IMAGE,
      localPhoto,
      savedId: null,
      bundledId: dish.id,
    });
  }

  // No request is sent and nothing is used: back to the recipe or screen the name was typed on, or closed.
  function not_now() {
    if (current.previous) return set_current(current.previous);
    set_current(null);
    router.back();
  }

  return (
    <Sheet>
      {/* "handled": with the keyboard up for the name box, a tap on a button works first time (see RecipeView). */}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingTop: 88, paddingBottom: 40, gap: 16 }]}>
        <Text style={type.title} accessibilityRole="header">
          {`We don't have this ${what} yet`}
        </Text>
        <Text style={type.body}>
          {current.typed
            ? `Relish doesn't have a recipe for ${current.guesses[0].name} yet.`
            : `It looks like ${current.guesses[0].name}, but Relish doesn't have a recipe for it.`}
        </Text>
        {!current.typed && <ReportRecipe dish="Photo matches" kind={current.kind} result={current.guesses.map((g) => g.name).join(", ")} />}
        {in_library.some(Boolean) && (
          <>
            <Text style={type.body}>Could it be one of these? Relish has them:</Text>
            {in_library.map((dish, i) =>
              dish ? (
                <Button
                  key={dish.id}
                  label={`Open ${dish.name}`}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void open_library(i)}
                />
              ) : null,
            )}
          </>
        )}
        {unknown.length > 1 && (
          <>
            <Text style={type.body}>Which one should Relish make?</Text>
            <View style={styles.wrap}>
              {unknown.map((i) => (
                <Chip key={i} label={current.guesses[i].name} selected={i === target} onPress={() => set_target(i)} />
              ))}
            </View>
          </>
        )}
        {unknown.length > 0 && (
          <>
            <Text style={type.body}>{`Would you like Relish to make a recipe and a photo for ${name} with AI?`}</Text>
            <Text style={type.muted}>
              {`Relish will write the recipe, check it a second time, and make a photo of the ${what}. It can take up to a minute. ${ai_allowance_text(photosLeft, Boolean(current.correction))}`}
            </Text>
            <Notice>
              AI recipes are our best effort, checked twice before you see them. Still, check every ingredient and allergen before you cook
              or serve it, especially for anyone with a food allergy.
            </Notice>
            {problem && <Notice tone="error">{problem}</Notice>}
            <Button label="Make AI recipe and photo" busy={busy} onPress={() => void make()} />
          </>
        )}
        <Button label="Not now" variant="secondary" disabled={busy} onPress={not_now} />
        {/* Still in place of an unreadable photo, when that's what this question came from. */}
        <ManualCorrection initialKind={current.kind} correction={current.correction === true} />
      </ScrollView>
    </Sheet>
  );
}

/** What making an AI recipe uses, said before anything starts. photosLeft is null for subscribers. */
export function ai_allowance_text(photosLeft: number | null | undefined, correction: boolean): string {
  if (photosLeft === null) return "It's included with Premium.";
  if (correction)
    return typeof photosLeft === "number"
      ? `It uses 1 of your free recipe scans (${photosLeft} left).`
      : "It uses 1 of your free recipe scans.";
  return "It counts as one of the extra recipes that come with each photo.";
}

function Sheet({
  children,
  footer,
  on_share,
  share_tip,
  header,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** The recipe's title and how far the page has scrolled past its photo, for the solid bar that fades in. */
  header?: { title: string; scrolled: number; cover_height: number };
  /** Shows a share button at the top right, beside the close button. */
  on_share?: () => void;
  /** The one-time "you can share this" tip, shown under the share button after a first save. */
  share_tip?: React.ReactNode;
}) {
  const { recipe_requests } = useApp();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  // On Android the recipe fills the screen, so a solid band keeps scrolled text out from under the clock and icons.
  // On iOS it's a sheet below the status bar and needs no band.
  const [footer_height, set_footer_height] = useState(0);
  const status_space = Platform.OS === "android" ? insets.top : 0;
  const bar_shown = header ? header_shown(header.scrolled, header.cover_height, status_space) : false;
  const close = () => {
    recipe_requests.invalidate();
    router.back();
  };
  return (
    <View style={styles.screen}>
      <View
        style={[styles.handle, { top: 8 + status_space }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <UndoHost bottom={Math.max(insets.bottom, footer_height)}>
        {children}
        {footer && (
          <View
            pointerEvents="box-none"
            style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}
            onLayout={(event) => set_footer_height(event.nativeEvent.layout.height)}
          >
            {footer}
          </View>
        )}
      </UndoHost>
      {status_space > 0 && <View style={[styles.statusBand, { height: status_space }]} pointerEvents="none" />}
      {/* Over the photo: round floating buttons. Once the photo has scrolled away: a solid bar with the title. */}
      {!bar_shown && (
        <View style={[styles.topBar, { top: 18 + status_space }]} pointerEvents="box-none">
          <RoundButton icon="chevron-down" label="Close recipe" onPress={close} />
          {on_share && <RoundButton icon="share-outline" label="Share recipe" onPress={on_share} />}
        </View>
      )}
      {header && <RecipeHeader shown={bar_shown} title={header.title} top={status_space} on_close={close} on_share={on_share} />}
      {share_tip && (
        <View style={[styles.shareTip, { top: (bar_shown ? 8 : 18) + status_space + 52 }]} pointerEvents="box-none">
          {share_tip}
        </View>
      )}
      <View style={{ height: insets.bottom }} />
    </View>
  );
}

/** Shown while a recipe loads: the tapped dish's photo when there is one, otherwise the app's art. */
function Finding({ photo }: { photo?: number }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { height } = useWindowDimensions();
  return (
    <Sheet>
      <View style={[styles.cover, styles.placeholder, { height: Math.min(Math.round(height * 0.42), 400) }]}>
        {photo ? (
          <Image source={photo} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
        ) : (
          <RecipeCover id="loading" title="Your recipe" kind="meal" height={Math.min(Math.round(height * 0.42), 400)} />
        )}
      </View>
      <View style={styles.body} accessibilityLiveRegion="polite">
        <View style={styles.findingRow}>
          <ActivityIndicator color={colors.accentInk} />
          <Text style={type.body}>Finding your recipe…</Text>
        </View>
        <View style={[styles.skeleton, { width: "70%", height: 28 }]} />
        <View style={[styles.skeleton, { width: "100%" }]} />
        <View style={[styles.skeleton, { width: "85%" }]} />
      </View>
    </Sheet>
  );
}

/** A recipe that couldn't be shown. After a photo it offers a retake or a typed name; after a Home wall tap, just Close. */
function Problem({ message, source }: { message: string; source: "photo" | "wall" }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { open_camera } = useCamera();
  return (
    <Sheet>
      <View style={[styles.body, { paddingTop: 88 }]}>
        <Text style={type.title} accessibilityRole="header">
          {source === "wall" ? "Couldn't open that recipe" : "Let's try that again"}
        </Text>
        <Notice tone="error">{message}</Notice>
        {source === "photo" && (
          <>
            <Button
              label="Retake photo"
              onPress={() => {
                router.back();
                open_camera();
              }}
            />
            <ManualCorrection initialKind="meal" correction />
          </>
        )}
        <Button label="Close" variant="secondary" onPress={() => router.back()} />
      </View>
    </Sheet>
  );
}

function RecipeView({ current, on_open_related }: { current: Ready; on_open_related: (dish: CollectionDish) => void }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { set_current, api, saved, saved_sync, ratings, recipe_requests } = useApp();
  const preferences = usePreferences();
  const saving = useRef(false);
  const version_pending = useRef(false);
  const { photosLeft, refresh_allowance } = useCamera();
  // Premium, free, or still loading: decides which versions show a lock. Opening a version checks the same allowance.
  const plan = plan_from_allowance(photosLeft);
  // An allowance that couldn't be loaded is asked for again here, so the locks settle instead of guessing.
  useEffect(() => {
    if (photosLeft === undefined) refresh_allowance?.();
  }, [photosLeft, refresh_allowance]);
  const insets = useSafeAreaInsets();
  const { width, height, fontScale = 1 } = useWindowDimensions();
  const { recipe, kind, guesses, selected } = current;
  const bundled_cover_id = current.bundledId ?? current.coverDishId;
  const related = related_dishes(bundled_cover_id);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const body_at = useRef(0);
  const related_at = useRef(0);
  const nutrition_at = useRef<number | null>(null);
  const nutrition_heading = useRef<ComponentRef<typeof Text>>(null);

  const dishName = guesses[selected]?.name ?? recipe.title;
  const [diet, set_diet] = useState<Diet | null>(current.diet ?? null);
  const [busy, set_busy] = useState(false);
  // Whether "Show the regular recipe" wrapped onto its own line under the version's name; the "·" between them is
  // only seen while they share a line, so it never dangles at the end of one. (It keeps its space, so hiding it
  // can't move the link back up a line.)
  const [cover_offset, set_cover_offset] = useState(0);
  const [caption_height, set_caption_height] = useState(40);
  const [problem, set_problem] = useState<string | null>(null);
  // Save problems show beside the Save button, not at the top of the page, so they're seen and announced.
  const [save_problem, set_save_problem] = useState<string | null>(null);
  const [saved_notice, set_saved_notice] = useState<string | null>(null);
  // Shares the version on screen: its serving size, its diet version, the person's own note and, for a recipe from
  // their own photo, that photo. Android can't send text and a photo together, so it asks which one. A bundled recipe's
  // cover is Relish's own picture, not the person's photo, so its recipe is shared straight away with no question
  // (that question was a pop-up some Android phones never drew, so Share looked like it did nothing).
  const share_recipe = async () => {
    const rating = await ratings?.get(kind, dishName).catch(() => null);
    const message = recipe_as_text(recipe, { servings, mine, diet, note: rating?.note, store_url: STORE_URL });
    const photo = bundled_cover_id ? null : current.localPhoto;
    const share_text = () => void Share.share({ message }).catch(() => undefined);
    if (!photo) return share_text();
    if (Platform.OS === "ios") return void Share.share({ message, url: photo }).catch(() => undefined);
    Alert.alert("Share", "What would you like to share?", [
      { text: "The recipe", onPress: share_text },
      {
        text: "Your photo",
        onPress: () => void Sharing.shareAsync(photo, { mimeType: "image/jpeg", dialogTitle: recipe.title }).catch(() => undefined),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };
  const [notice, set_notice] = useState<string | null>(
    current.diet && current.diet !== "non-alcoholic" ? `Showing the ${current.diet} version, from your diet in Settings.` : null,
  );
  // A recipe opened from the meal plan starts at the servings it was planned for.
  const [servings, set_servings] = useState(current.servings ?? (recipe.servings || 1));
  const nutrition_key = JSON.stringify([kind, recipe.title, recipe.servings, recipe.ingredients, recipe.cocktail]);
  const [calorie_estimate, set_calorie_estimate] = useState<{ key: string; calories: number } | null>(null);

  const [shownRecipe, set_shown_recipe] = useState(recipe);
  // "Make it non-vegetarian / non-vegan": which one is showing, and the recipe it was made from, so tapping it again
  // goes straight back without asking the server.
  const [addition, set_addition] = useState<Addition | null>(null);
  const [original, set_original] = useState<Recipe | null>(null);
  const [original_ai, set_original_ai] = useState<boolean | undefined>(undefined);
  const [original_unchecked, set_original_unchecked] = useState(false);
  const base = addition && original ? original : recipe;
  // The standard recipe that was on screen before a diet version, so switching back never asks the server again.
  const [standard, set_standard] = useState<{ recipe: Recipe; ai?: boolean; unchecked?: boolean } | null>(null);
  // The recipe the Lighter version replaced, while it shows; tapping Lighter again goes straight back to it.
  const [lighter_from, set_lighter_from] = useState<Recipe | null>(null);

  // A new version (another match or a diet) starts at its own serving size.
  if (recipe !== shownRecipe) {
    set_shown_recipe(recipe);
    set_servings(recipe.servings || 1);
  }
  // Another dish (a typed correction or another match) starts with its own versions: nothing chosen or remembered
  // for the last dish carries over to it. The name comes from the match, or (a recipe opened from Saved has none) from
  // the standard recipe, never from the version on screen, whose title changes ("Gimlet (non-alcoholic)").
  const stable_name = guesses[selected]?.name ?? (standard?.recipe ?? lighter_from ?? base).title;
  const dish_identity = `${kind}|${stable_name}|${current.bundledId ?? ""}`;
  const [shown_dish, set_shown_dish] = useState(dish_identity);
  if (dish_identity !== shown_dish) {
    set_shown_dish(dish_identity);
    set_standard(null);
    set_addition(null);
    set_original(null);
    set_lighter_from(null);
    set_diet(current.diet ?? null);
  }
  // A timer's alert opened this recipe over the page that was here: at the servings it is being cooked for.
  const [shown_alert, set_shown_alert] = useState(current.alert_at);
  if (current.alert_at !== shown_alert) {
    set_shown_alert(current.alert_at);
    set_servings(current.servings ?? (recipe.servings || 1));
  }

  // Every recipe opened here (bundled or made with AI) goes into this account's Recently viewed, as its standard recipe.
  const { recent } = useApp();
  // A bundled dish is kept by its id, whatever version shows; a recipe made with AI only as its standard recipe.
  const record = Boolean(current.bundledId) || (diet === null && !addition);
  // "Saved" shows for a recipe already in Saved however it was opened (Explore, Recently viewed, or switching back from
  // a version), with its kept cover when the screen has none, so saving it again never replaces that cover.
  useEffect(() => {
    if (current.savedId) return;
    let live = true;
    const active = recipe_requests.capture();
    saved
      .list()
      .then((list) => {
        // Someone's own recipe is only "Saved" on its own page, never for a Relish recipe of the same name.
        const match = list.find((s) => s.kind === kind && s.recipe.title === recipe.title && Boolean(s.mine) === Boolean(current.mine));
        if (live && active() && match)
          set_current({ ...current, savedId: match.id, localPhoto: current.localPhoto ?? match.photo_uri ?? null });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [saved, current, kind, recipe.title, set_current, recipe_requests]);

  const mine = current.mine === true;
  // Someone's own recipe has only the photo they added: no library photo is looked up or made for it.
  const cover = useDishImage(api, kind, dishName, current.image, {
    lookUp: !mine && !current.localPhoto && current.image.status === "unavailable",
  });
  const coverUri = current.localPhoto ?? cover.uri;
  // The person's own photo may be gone from this phone: the journal shows then, as it does in Kitchen.
  const [failed_photo, set_failed_photo] = useState<string | null>(null);
  const shows_journal = mine && (!coverUri || coverUri === failed_photo);
  const cover_dish = dish_by_id(bundled_cover_id);
  const regular_cover_title = cover_dish?.name ?? (standard?.recipe ?? original)?.title;
  // A logged regular recipe is the photo's own recipe, so it doesn't need "Photo shows the regular recipe".
  const logged_regular = current.loggedVersion !== undefined && current.loggedVersion.toLowerCase() === "regular";
  const regular_cover = diet !== null || addition !== null || (Boolean(current.coverDishId) && !logged_regular);
  const cover_label = regular_cover ? `Photo of ${regular_cover_title ?? "the regular recipe"}` : `Photo of ${recipe.title}`;
  // A saved recipe whose kept photo went missing gets its library photo back in Saved once it's found here.
  useEffect(() => {
    if (current.savedId && cover.path && !current.localPhoto) void saved.restore_cover(current.savedId, cover.path).catch(() => {});
  }, [saved, current.savedId, current.localPhoto, cover.path]);
  // Recorded again once a photo that was still being made is ready, so Home shows it too.
  useEffect(() => {
    if (record && !mine) record_viewed(recent, current, dishName, cover.path);
  }, [recent, current, dishName, record, cover.path, mine]);
  const factor = servings / (recipe.servings || 1);
  const steps_note = step_amounts_note(recipe.steps, recipe.servings, servings);
  const coverHeight = Math.min(Math.round(height * 0.42), 400);
  const cover_scrolled = cover_offset >= coverHeight - caption_height - 108 - insets.top;

  /** Scrolls to a section and, with a screen reader on, moves its focus to the section's heading. */
  async function jump_to(at: { current: number | null }, heading: { current: ComponentRef<typeof Text> | null }) {
    const screen_reader = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
    const offset = at.current;
    if (offset === null || !scroll.current) return;
    scroll.current.scrollTo({ y: Math.max(0, body_at.current + offset - 90 - insets.top), animated: !screen_reader });
    if (screen_reader) {
      requestAnimationFrame(() => {
        if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
      });
    }
  }

  // The diets chosen in the first-launch tour (or later in Settings). Bundled dishes open in their vegetarian or vegan
  // version on their own (see useOpenWallDish); other diets come from the server and wait for a tap.
  const myDiets = diets_for_kind(useOnboarding().values.diets, kind);
  // Only diets that need a real change are offered; diets the recipe already meets are shown as labels instead.
  const profile = useMemo(() => {
    const dish = dish_by_id(current.bundledId) ?? undefined;
    const regular = dish && bundled_recipe(dish);
    return diet === null && dish && regular ? bundled_diet_profile(dish.id, regular, kind) : diet_profile(base, kind);
  }, [current.bundledId, kind, diet, base]);
  // Only from the standard recipe: a vegetarian version of a meat dish doesn't get "Make it non-vegetarian".
  const additions = diet === null && !mine && !lighter_from ? additions_for(profile, kind) : [];
  // A library dish's written lighter version, offered from its regular recipe (or while it shows) when it really is
  // lighter by the build's numbers (health/lighter.ts).
  const { show_calories } = useHealthSettings();
  const lighter_offer = !mine && diet === null && !addition ? bundled_lighter(current.bundledId) : null;
  const regular_now = current.bundledId ? bundled_version(current.bundledId, null)?.recipe : undefined;
  const lighter =
    lighter_offer &&
    (lighter_from || (regular_now && recipe.title === regular_now.title && recipe.ingredients.length === regular_now.ingredients.length))
      ? lighter_offer
      : null;
  const health = health_facts(recipe, kind);
  const badges = mine ? [] : recipe_badges(health, show_calories);
  // A minimum (an alcohol-free version written as a sentence) shows as "at least 70 cal" rather than nothing.
  const minimum_calories = known(health, "calories") === null ? known(health, "calories", true) : null;
  const shown_calories =
    known(health, "calories") ?? minimum_calories ?? (calorie_estimate?.key === nutrition_key ? calorie_estimate.calories : null);
  const glance = mine
    ? null
    : glance_line({
        kind,
        badges,
        calories: shown_calories,
        drinks: kind === "cocktail" ? standard_drinks(recipe) : null,
        show_calories,
        calories_at_least: minimum_calories !== null,
      });
  const tapHint = mine ? [] : myDiets.filter((d) => d !== diet && (profile.options.includes(d) || profile.status[d]?.status === "review"));
  const dietUnverified = diet !== null && !profile.fits.includes(diet);
  const top_notice = recipe_notice({
    problem,
    busy,
    unverified_diet: dietUnverified ? diet : null,
    notice,
    tap_hint: tapHint,
    preferences_error: !!preferences.error,
  });

  async function load_version(index: number, nextDiet: Diet | null) {
    if (busy || version_pending.current) return;
    version_pending.current = true;
    set_busy(true);
    try {
      const active = recipe_requests.begin();
      const guess = guesses[index];
      const same = index === selected;
      set_problem(null);
      set_notice(null);
      const local = current.bundledId && same ? bundled_version(current.bundledId, nextDiet) : null;
      // The same rule the Make it cards and the Diet versions sheet use for their locks (premiumVersions.ts).
      if (version_needs_premium(local ? current.bundledId : undefined, nextDiet) && !(await premium_or_problem(active))) return;
      if (!active()) return;
      // The standard recipe: the one kept from before, the regular recipe on screen, or, when the dish opened in a diet
      // version on its own, the bundled dish's regular recipe. Never a diet version.
      const regular = current.bundledId ? bundled_version(current.bundledId, null)?.recipe : undefined;
      const standard_now =
        standard ??
        (diet === null
          ? {
              recipe: base,
              ai: addition ? original_ai : current.ai,
              unchecked: addition ? original_unchecked : current.uncheckedRecipe === base,
            }
          : regular
            ? { recipe: regular, ai: current.ai }
            : null);
      // Remembers the standard recipe the first time a diet version replaces it.
      const keep_standard = () => {
        if (same && !standard && standard_now) set_standard(standard_now);
      };
      // Back to the standard recipe this was opened with: it's already here.
      if (same && nextDiet === null && standard) {
        set_addition(null);
        set_original(null);
        set_diet(null);
        set_standard(null);
        set_current({
          ...current,
          recipe: standard.recipe,
          uncheckedRecipe: standard.unchecked ? standard.recipe : undefined,
          ai: standard.ai,
          savedId: null,
        });
        return;
      }
      // A dish from the bundled collection has hand-written vegetarian and vegan versions: shown at once, offline.
      if (local) {
        keep_standard();
        set_addition(null);
        set_original(null);
        set_diet(nextDiet);
        if (local.already && nextDiet) set_notice(`This recipe is already ${nextDiet}.`);
        set_current({ ...current, recipe: local.recipe, savedId: null });
        return;
      }
      // A version the recipe already carries (the written non-alcoholic one) is used as it is, with no AI request.
      const written = same && nextDiet && standard_now ? curated_version(standard_now.recipe, nextDiet) : null;
      if (written && nextDiet) {
        keep_standard();
        set_addition(null);
        set_original(null);
        set_diet(nextDiet);
        if (nextDiet !== "non-alcoholic") set_notice(`Relish's own ${nextDiet} version of this recipe.`);
        // It is written from the standard recipe, so it is no more checked than that one.
        set_current({
          ...current,
          recipe: written,
          savedId: null,
          ai: standard_now?.ai,
          uncheckedRecipe: standard_now?.unchecked ? written : undefined,
        });
        return;
      }
      // Another guess that Recipeak already has opens its own checked recipe, with no AI request.
      const other = !same && !nextDiet && guess ? find_bundled_dish(kind, guess.name) : null;
      const other_recipe = other && bundled_recipe(other);
      if (other && other_recipe) {
        set_addition(null);
        set_original(null);
        set_diet(null);
        set_standard(null);
        const photo = await bundled_photo_uri(other);
        if (!active()) return;
        set_current({
          ...current,
          recipe: other_recipe,
          selected: index,
          image: NO_IMAGE,
          localPhoto: photo,
          savedId: null,
          bundledId: other.id,
          coverDishId: undefined,
          ai: false,
        });
        return;
      }
      set_busy(true);
      try {
        const next = await api.recipe(guess?.name ?? recipe.title, kind, nextDiet ?? undefined, { signal: active.signal });
        if (!active()) return;
        // Keep the original and its undo action until the replacement has actually arrived.
        if (same && nextDiet) keep_standard();
        else set_standard(null);
        set_addition(null);
        set_original(null);
        set_diet(nextDiet);
        // Anything the server writes is made with AI, and a different guess is no longer the bundled dish.
        set_current({
          ...current,
          recipe: next.recipe,
          uncheckedRecipe: next.checked !== false ? undefined : next.recipe,
          selected: index,
          image: next.image,
          localPhoto: null,
          savedId: null,
          ai: true,
          ...(index !== selected ? { bundledId: undefined, coverDishId: undefined } : {}),
        });
      } catch (error) {
        if (!active()) return;
        if (error instanceof ApiError && error.needsUpgrade) router.push({ pathname: "/upgrade", params: { reason: error.upgradeReason } });
        else set_problem(error instanceof ApiError ? error.message : "Couldn't load that version. Please try again.");
      } finally {
        set_busy(false);
      }
    } finally {
      version_pending.current = false;
      set_busy(false);
    }
  }

  /** True for subscribers. Opens the Premium screen for free accounts, or explains when the plan can't be checked. */
  async function premium_or_problem(active: () => boolean): Promise<boolean> {
    try {
      const premium = await is_subscriber();
      if (!active()) return false;
      if (premium) return true;
      router.push({ pathname: "/upgrade", params: { reason: "versions" } });
    } catch {
      if (!active()) return false;
      set_problem("Couldn't check your Premium status. Check your connection and try again.");
    }
    return false;
  }

  async function load_addition(next: Addition) {
    if (busy || version_pending.current) return;
    version_pending.current = true;
    set_busy(true);
    try {
      set_problem(null);
      set_notice(null);
      // Tapping the one that's showing goes back to the recipe it was made from.
      if (next === addition && original) {
        set_addition(null);
        set_original(null);
        set_current({
          ...current,
          recipe: original,
          uncheckedRecipe: original_unchecked ? original : undefined,
          savedId: null,
          ai: original_ai,
        });
        return;
      }
      const active = recipe_requests.begin();
      if (!(await premium_or_problem(active)) || !active()) return;
      set_busy(true);
      try {
        const from = original ?? recipe;
        const made = await api.recipe_addition(dishName, next, from, active.signal);
        if (!active()) return;
        set_original(from);
        set_original_ai(current.ai);
        const unchecked = original ? original_unchecked : current.uncheckedRecipe === recipe;
        set_original_unchecked(unchecked);
        set_addition(next);
        // Rewritten from that recipe with no second check, so it is no more checked than it.
        set_current({ ...current, recipe: made, uncheckedRecipe: unchecked ? made : undefined, savedId: null, ai: true });
      } catch (error) {
        if (!active()) return;
        if (error instanceof ApiError && error.needsUpgrade) router.push({ pathname: "/upgrade", params: { reason: error.upgradeReason } });
        else set_problem(error instanceof ApiError ? error.message : "Couldn't make that version. Please try again.");
      } finally {
        set_busy(false);
      }
    } finally {
      version_pending.current = false;
      set_busy(false);
    }
  }

  /** "Lighter": the written lighter version, Premium like the other versions; tapping it again goes back. */
  async function load_lighter() {
    if (busy || version_pending.current || !lighter) return;
    version_pending.current = true;
    set_busy(true);
    try {
      set_problem(null);
      set_notice(null);
      if (lighter_from) {
        set_current({ ...current, recipe: lighter_from, savedId: null });
        set_lighter_from(null);
        return;
      }
      const active = recipe_requests.begin();
      if (version_needs_premium(current.bundledId, "lighter") && !(await premium_or_problem(active))) return;
      if (!active()) return;
      set_lighter_from(recipe);
      set_current({ ...current, recipe: lighter.recipe, savedId: null });
    } finally {
      version_pending.current = false;
      set_busy(false);
    }
  }

  const after_save = useStoreReviewPrompt();
  async function toggle_save() {
    // One save or removal at a time: a double tap must not save twice or leave an extra photo behind.
    if (preferences.busy || busy || version_pending.current || saving.current) return;
    saving.current = true;
    const active = recipe_requests.begin();
    set_save_problem(null);
    set_saved_notice(null);
    try {
      if (current.savedId) {
        await saved.remove(current.savedId);
        sync_saved();
        if (!active()) return;
        set_current({ ...current, savedId: null });
      } else if (mine) {
        // Someone's own recipe opened from the Portion log after it left Saved: it goes back to My Recipes as theirs,
        // within the free plan's own-recipe limit.
        const limit = (await is_subscriber()) ? undefined : FREE_OWN_RECIPES;
        if (!active()) return;
        const entry = await saved.save_own(kind, recipe, limit === undefined ? {} : { limit });
        sync_saved();
        if (!active()) return;
        set_current({ ...current, savedId: entry.id });
        set_saved_notice(entry.id);
      } else {
        // Saved with its cover photo, downloaded to the phone so Saved works offline. Free accounts keep up to 10
        // recipes, however they found them (a photo or the Home wall); photosLeft is null only for subscribers.
        const limit = (await is_subscriber()) ? undefined : FREE_SAVED_RECIPES;
        if (!active()) return;
        const entry = await saved.save(kind, recipe, preferences.ready && preferences.values.saveCoverPhotos ? coverUri : null, {
          limit,
          ai: current.ai,
          unchecked: current.uncheckedRecipe === recipe,
          // The bundled photo, or the library photo's path, so the cover can always be found again.
          bundled_id: bundled_cover_id,
          image_url: current.image.status === "ready" ? current.image.url : cover.path,
        });
        sync_saved();
        if (!active()) return;
        set_current({ ...current, savedId: entry.id });
        set_saved_notice(entry.id);
        after_save();
      }
    } catch (error) {
      if (!active()) return;
      if (error instanceof SavedLimitError) router.push({ pathname: "/upgrade", params: { reason: "saved" } });
      else if (error instanceof OwnRecipeLimitError) router.push({ pathname: "/upgrade", params: { reason: "own_recipes" } });
      else
        set_save_problem(
          error instanceof ApiError ? "Couldn't check your Premium status. Check your connection and try again." : (error as Error).message,
        );
    } finally {
      saving.current = false;
    }
  }

  // Premium keeps Saved with the account, so a change here reaches the account's other phones. Saved on this phone
  // already has it; a sync that fails is tried again the next time Saved opens.
  function sync_saved() {
    if (photosLeft === null) void saved_sync?.sync().catch(() => {});
  }

  async function is_subscriber(): Promise<boolean> {
    if (photosLeft !== undefined) return photosLeft === null;
    // Not known yet: ask the server. If it can't be reached, the save stops with a "try again" message, so it
    // neither lets a free account past its limit nor wrongly shows a subscriber the paywall.
    return (await api.allowance()).premium;
  }

  // A written version shown as a sentence (no ingredient list) can't be checked for other diets, so it offers only the
  // way back to the original rather than versions of a drink that may already fit them.
  const sentence_only = diet !== null && recipe.ingredients.length === 0;
  // Someone's own recipe has no AI versions: it shows its "Already …" labels only.
  const choices =
    mine || lighter_from
      ? []
      : sentence_only
        ? [diet]
        : DIETS.filter((d) => profile.options.includes(d) || profile.status[d]?.status === "review" || d === diet);

  // Every version this recipe has, in one "Make it" row under Prep, Cook and Serves.
  const make_it = make_it_chips({
    kind,
    diets: choices.filter((d): d is Diet => d !== null),
    additions,
    lighter: lighter ? { detail: lighter_detail(lighter.regular, lighter.lighter, show_calories) } : null,
    diet,
    addition,
    lighter_showing: Boolean(lighter_from),
    bundled_id: current.bundledId,
  });
  const alcohol_free = curated_version(base, "non-alcoholic");
  const free_calories = alcohol_free ? known(health_facts(alcohol_free, kind), "calories") : null;
  const changes = make_it.map((chip) =>
    chip.key === "non-alcoholic"
      ? { ...chip, detail: `${show_calories && free_calories !== null ? `${Math.round(free_calories)} cal · ` : ""}no alcohol` }
      : chip.key === "lighter"
        ? { ...chip, detail: chip.detail?.split(" · ")[0] }
        : chip,
  );
  const showing = make_it.find((chip) => chip.selected) ?? null;
  function choose_version(chip: MakeItChip) {
    if (chip.key === "lighter") return void load_lighter();
    if (chip.key === "non-vegetarian" || chip.key === "non-vegan") return void load_addition(chip.key);
    void load_version(selected, chip.key === diet ? null : chip.key);
  }
  /** "Show the regular recipe": back from whichever version is on screen. */
  function show_regular() {
    if (lighter_from) return void load_lighter();
    if (addition) return void load_addition(addition);
    void load_version(selected, null);
  }

  const fixed_yield = recipe.ingredients.length === 0;
  // Keep the meal plan button beside Save. The shopping action sits with the ingredients it uses.
  const plan_actions = useRecipePlanActions({
    kind,
    recipe,
    servings,
    saved_id: current.savedId,
    bundled_id: bundled_cover_id,
    ai: current.ai,
    unchecked: current.uncheckedRecipe === recipe,
    mine,
  });
  // The bottom bar holds the stepper, Save and Start cooking. On phone widths Save puts its word under its icon and the
  // stepper's buttons draw a little smaller (their touch area stays 44 with hitSlop), and on very narrow ones the
  // stepper gets compact, so Start cooking keeps its words on one line.
  const compact_save = width < 440;
  const tight = width < 360;
  // With large text the servings get their own line, so "Start cooking" keeps whole words.
  const stack_bar = fontScale > 1.3;
  const step_size = tight ? 36 : compact_save ? 40 : undefined;
  const start_label = kind === "cocktail" ? "Start mixing" : "Start cooking";
  const footer = (
    <View style={[styles.bottomBar, { position: "relative", paddingBottom: insets.bottom + 12 }]}>
      {plan_actions.panel}
      {save_problem && <Notice tone="error">{save_problem}</Notice>}
      <View testID="recipe-bar" style={[styles.bottomRow, stack_bar && styles.bottomStack]}>
        <View style={[styles.stepper, compact_save && { gap: 4 }]}>
          {/* A version written as a sentence keeps its amounts in the method, which can't be scaled: its yield is fixed. */}
          {fixed_yield ? null : (
            <RoundButton
              icon="remove"
              label="Fewer servings"
              small
              size={step_size}
              onPress={() => set_servings(Math.max(1, servings - 1))}
            />
          )}
          <Text
            style={[styles.servings, tight && styles.servingsTight]}
            accessibilityLabel={`Serves ${servings}`}
            accessibilityLiveRegion="polite"
          >
            {tight ? `×${servings}` : `Serves ${servings}`}
          </Text>
          {fixed_yield ? null : (
            <RoundButton icon="add" label="More servings" small size={step_size} onPress={() => set_servings(Math.min(50, servings + 1))} />
          )}
        </View>
        <View style={[styles.actionsRow, stack_bar && styles.actionsStack]}>
          {mine && current.savedId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit your recipe"
              onPress={() => router.push({ pathname: "/my-recipe", params: { id: current.savedId } })}
              style={({ pressed }) => [styles.save, compact_save && styles.saveCompact, pressed_style(pressed)]}
            >
              <Ionicons name="create-outline" size={20} color={colors.text} accessible={false} />
              <Text style={[styles.saveText, compact_save && styles.saveWordCompact]}>Edit</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={current.savedId ? "Saved. Tap to remove from Saved" : "Save recipe"}
              accessibilityState={{ disabled: preferences.busy || busy }}
              disabled={preferences.busy || busy}
              onPress={toggle_save}
              style={({ pressed }) => [
                styles.save,
                compact_save && styles.saveCompact,
                current.savedId && styles.saved,
                pressed_style(pressed),
              ]}
            >
              <Ionicons name={current.savedId ? "bookmark" : "bookmark-outline"} size={20} color={colors.text} accessible={false} />
              <Text style={[styles.saveText, compact_save && styles.saveWordCompact]}>{current.savedId ? "Saved" : "Save"}</Text>
            </Pressable>
          )}
          {/* The page's one primary (accent) button. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={start_label}
            accessibilityHint="Opens the steps one at a time, for your servings"
            onPress={() => router.push({ pathname: "/cook", params: { servings: String(servings) } })}
            style={({ pressed }) => [styles.start, stack_bar && { flex: 1 }, pressed_style(pressed)]}
          >
            <Text style={styles.startText}>{start_label}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <Sheet
      footer={footer}
      header={{ title: recipe.title, scrolled: cover_offset, cover_height: coverHeight }}
      on_share={() => void share_recipe()}
    >
      {/* "handled": with the keyboard up (the name box, or the report sheet, whose touches pass through this screen), a
          tap on a button works first time instead of only closing the keyboard. */}
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => set_cover_offset(event.nativeEvent.contentOffset.y)}
        contentContainerStyle={{ paddingBottom: 112 + insets.bottom }}
      >
        {/* Cover photo from the shared library; the app's art shows while it's being created. */}
        <View style={[styles.cover, { width, height: coverHeight }]}>
          {shows_journal ? (
            <OwnRecipeCover title={recipe.title} width={width} height={coverHeight} />
          ) : coverUri ? (
            <FocusedCover
              uri={coverUri}
              width={width}
              height={coverHeight}
              label={cover_label}
              on_error={mine ? () => set_failed_photo(coverUri) : undefined}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
              <RecipeCover
                id={current.bundledId ?? current.savedId ?? recipe.title}
                title={recipe.title}
                kind={kind}
                width={width}
                height={coverHeight}
              />
              {cover.pending && (
                <View style={styles.creating}>
                  <ActivityIndicator color={colors.muted} size="small" />
                  <Text style={type.muted}>Creating photo…</Text>
                </View>
              )}
            </View>
          )}
          <LinearGradient colors={["rgba(0,0,0,0.4)", "rgba(0,0,0,0)"]} locations={[0, 0.3]} style={StyleSheet.absoluteFill} />
          {/* One quiet badge for what the photo is: "AI image", and "· regular recipe" for a version, which has no photo
              of its own (so the cover may show meat or fish the version leaves out). */}
          {coverUri && !shows_journal && !cover_scrolled && (!mine || regular_cover) && (
            <View
              style={styles.aiLabel}
              onLayout={(event) => set_caption_height(event.nativeEvent.layout.height)}
              accessible
              accessibilityLabel={[!mine && "AI-generated image.", regular_cover && "Photo shows the regular recipe."]
                .filter(Boolean)
                .join(" ")}
            >
              <Text style={styles.aiLabelText}>
                {[!mine && "AI image", regular_cover && (mine ? "Photo shows the regular recipe" : "regular recipe")]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          )}
        </View>

        <View
          style={styles.body}
          onLayout={(event) => {
            body_at.current = event.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.kicker}>{kind === "cocktail" ? "Drink" : "Meal"}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {recipe.title}
          </Text>
          {/* A version on screen (Lighter, Alcohol-free, Vegan…) says so first, with the regular recipe one tap away. */}
          {(showing || diet !== null) && (
            <View
              style={[styles.versionRow, fontScale > 1.3 && styles.versionStack]}
              testID="version-banner"
              accessibilityLiveRegion="polite"
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexShrink: 1,
                  ...(fontScale > 1.3 ? { width: "100%" as const } : { flex: 1 }),
                }}
              >
                <Ionicons name="swap-horizontal" size={18} color={colors.muted} accessible={false} />
                <Text style={[type.muted, { flex: 1, flexShrink: 1 }]}>
                  {showing?.banner ??
                    `${diet === "non-alcoholic" ? "Alcohol-free" : (diet ?? "").replace(/^./, (c) => c.toUpperCase())} version`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Show the regular recipe"
                accessibilityHint={diet === "non-alcoholic" ? "Shows this drink with its alcohol" : "Shows the recipe without this change"}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={show_regular}
                style={{ minHeight: 44, maxWidth: "100%", flexShrink: 1, justifyContent: "center" }}
              >
                <Text style={[type.muted, { color: colors.text, fontWeight: "600", textDecorationLine: "underline" }]}>Show regular</Text>
              </Pressable>
            </View>
          )}
          <Text style={[type.body, { marginTop: 8 }]}>{recipe.description}</Text>

          {guesses.length > 1 && (
            <>
              <Text style={type.heading} accessibilityRole="header">
                Closest matches
              </Text>
              <View style={styles.matches}>
                {guesses.map((g, i) => (
                  <MatchCard
                    key={g.name}
                    kind={kind}
                    guess={g}
                    selected={i === selected}
                    onPress={() => i !== selected && load_version(i, null)}
                  />
                ))}
              </View>
            </>
          )}

          {!!guesses.length && !current.picked && <ManualCorrection initialKind={kind} />}

          <View style={styles.stats}>
            {/* No prep time is shown as a dash, never "No cooking". Someone's own recipe may give no times at all: a
                time it leaves out is a dash, and there's no total. */}
            <Stat label="Prep" value={recipe.prep_minutes > 0 ? format_minutes(recipe.prep_minutes) : "—"} />
            <Stat label="Cook" value={mine && recipe.cook_minutes <= 0 ? "—" : format_minutes(recipe.cook_minutes)} />
            {!!recipe.wait_minutes && <Stat label="Wait" value={format_minutes(recipe.wait_minutes)} />}
            <Stat label="Serves" value={String(servings)} />
          </View>
          {!(mine && recipe.prep_minutes + recipe.cook_minutes + (recipe.wait_minutes ?? 0) <= 0) && (
            <Text style={styles.totalTime}>{total_time_line(recipe)}</Text>
          )}
          {/* The health line, right under the times on every version, from the nutrition of the version on screen. */}
          {glance && (
            <Pressable
              testID="recipe-glance"
              accessibilityRole="button"
              accessibilityLabel={glance.spoken}
              accessibilityHint={GLANCE_HINT}
              onPress={() => void jump_to(nutrition_at, nutrition_heading)}
              style={({ pressed }) => [styles.glance, pressed_style(pressed)]}
            >
              {glance.parts.map((part) => (
                <View key={part} style={styles.glancePill}>
                  <Text style={styles.glanceText}>{part}</Text>
                </View>
              ))}
            </Pressable>
          )}
          {/* What to do with the version on screen: Log it · Plan, as equal icon buttons with their words.
              Share sits at the top of the photo, and "Add missing to list" by the ingredients it adds. */}
          <View style={styles.actionRow} testID="recipe-actions">
            <AddToLog
              trigger="action"
              kind={kind}
              recipe={recipe}
              diet={diet ?? logged_diet({ version: current.loggedVersion, recipe: current.loggedRecipe }, recipe)}
              bundled_id={bundled_cover_id}
              saved_id={current.savedId}
              mine={mine}
              estimated_calories={calorie_estimate?.key === nutrition_key ? calorie_estimate.calories : undefined}
            />
            {plan_actions.plan_action}
          </View>
          {saved_notice && current.savedId === saved_notice && (
            <Text style={type.muted} accessibilityLiveRegion="polite">
              Saved to Kitchen
            </Text>
          )}
          {/* Every version, high on the page: Lighter, Alcohol-free, Vegetarian, Vegan and the rest. */}
          <MakeItRow chips={changes} plan={plan} busy={busy} on_choose={choose_version} />
          <DietAllergens
            recipe={recipe}
            kind={kind}
            fits={diet === null && !addition && !lighter_from ? profile.fits : diet_profile(recipe, kind).fits}
            versions={make_it.filter((chip) => chip.key !== "lighter")}
            plan={plan}
            busy={busy}
            mine={mine}
            on_choose={choose_version}
          />
          {top_notice && <Notice tone={top_notice.tone}>{top_notice.text}</Notice>}

          {!!(recipe.cocktail?.glass.trim() || recipe.cocktail?.garnish.trim()) && (
            <View style={styles.serve}>
              <Ionicons name="wine-outline" size={22} color={colors.muted} accessible={false} />
              <Text style={[type.body, { flex: 1 }]}>{serve_line(recipe.cocktail!)}</Text>
            </View>
          )}

          <View style={styles.ingredientsHead}>
            {/* Never narrower than its word: with large text the link goes under it instead. */}
            <Text style={[type.heading, { flexGrow: 1, flexShrink: 0 }]} accessibilityRole="header" testID="ingredients-title">
              Ingredients
            </Text>
            {plan_actions.shopping_link}
          </View>
          <Text style={type.muted} testID="ingredients-for" accessibilityLiveRegion="polite">
            {ingredients_heading(kind, recipe, servings)}
          </Text>
          {plan_actions.shopping_note}
          {recipe.ingredients.length === 0 && <Text style={type.body}>{METHOD_HAS_AMOUNTS}</Text>}
          <FadeOnChange change_key={recipe.title}>
            {recipe.ingredients.map((ingredient, i) => {
              const scaled = scale_amount(ingredient.amount, factor);
              const amount = [scaled, ingredient.unit].filter((p) => p.trim()).join(" ");
              return (
                <View
                  key={i}
                  style={styles.ingredient}
                  accessible
                  accessibilityLabel={format_ingredient({ ...ingredient, amount: scaled })}
                >
                  <Text style={styles.amount}>{amount || "•"}</Text>
                  <Text style={[type.body, { flex: 1 }]}>{ingredient.item}</Text>
                </View>
              );
            })}
          </FadeOnChange>

          <Text style={type.heading} accessibilityRole="header">
            Steps
          </Text>
          {!!steps_note && (
            <Text style={type.muted} accessibilityLiveRegion="polite">
              {steps_note}
            </Text>
          )}
          <FadeOnChange change_key={recipe.title}>
            {recipe.steps.map((step, i) => (
              <View key={i} style={styles.step} accessible accessibilityLabel={`Step ${i + 1}. ${step}`}>
                <Text style={styles.stepNumber}>{String(i + 1).padStart(2, "0")}</Text>
                <Text style={[type.body, { flex: 1 }]}>{step}</Text>
              </View>
            ))}
          </FadeOnChange>

          {!!recipe.tips?.length && (
            <>
              <Text style={type.heading} accessibilityRole="header">
                Tips for success
              </Text>
              {recipe.tips.map((tip, i) => (
                <View key={i} style={styles.tip}>
                  <Ionicons name="bulb-outline" size={20} color={colors.muted} accessible={false} />
                  <Text style={[type.body, { flex: 1 }]}>{tip}</Text>
                </View>
              ))}
            </>
          )}
          {!!recipe.make_ahead && (
            <>
              <Text style={type.heading} accessibilityRole="header">
                Make ahead and storage
              </Text>
              <Text style={type.body}>{recipe.make_ahead}</Text>
            </>
          )}
          {!!recipe.variations?.length && (
            <>
              <Text style={type.heading} accessibilityRole="header">
                Variations
              </Text>
              {recipe.variations.map((variation, i) => (
                <View key={i} style={styles.tip}>
                  <Ionicons name="swap-horizontal-outline" size={20} color={colors.muted} accessible={false} />
                  <Text style={[type.body, { flex: 1 }]}>{variation}</Text>
                </View>
              ))}
            </>
          )}

          {recipe.cocktail?.non_alcoholic_version && (
            <>
              <Text style={type.heading}>Non-alcoholic version</Text>
              <Text style={type.body}>{recipe.cocktail.non_alcoholic_version}</Text>
            </>
          )}
          {!!recipe.note && (
            <>
              <Text style={type.heading}>Note</Text>
              <Text style={type.body}>{recipe.note}</Text>
            </>
          )}

          {!mine && (
            <View
              onLayout={(event) => {
                nutrition_at.current = event.nativeEvent.layout.y;
              }}
            >
              <NutritionPanel
                key={nutrition_key}
                on_estimate={(calories) => set_calorie_estimate({ key: nutrition_key, calories })}
                recipe={recipe}
                kind={kind}
                heading_ref={nutrition_heading}
                summary={
                  <>
                    <RecipeBadges badges={badges} />
                    {kind === "cocktail" && (
                      <>
                        <Text style={[type.body, { marginTop: 12 }]} testID="drink-line">
                          {drink_line(known(health, "calories"), standard_drinks(recipe), show_calories)}
                        </Text>
                        {/* An alcohol-free drink (or version) has no standard drinks to explain. */}
                        {diet !== "non-alcoholic" && !standard_drinks(recipe).alcohol_free && (
                          <Text style={type.muted} testID="standard-drinks-note">
                            {"US standard drinks: 14 g of alcohol each, from typical strengths. Labels vary."}
                          </Text>
                        )}
                      </>
                    )}
                  </>
                }
              />
            </View>
          )}

          {/* Ratings are kept by dish name and feed Relish's recipe feedback, so someone's own recipe isn't rated. */}
          {!mine && <RateRecipe key={`${kind}|${dishName}`} kind={kind} dish={dishName} />}

          {/* Below the rating: other meals and cocktails that go with this one (related.ts). */}
          {!!related.length && (
            <View
              onLayout={(event) => {
                related_at.current = event.nativeEvent.layout.y;
              }}
            >
              <RelatedRecipes dishes={related} on_open={on_open_related} />
            </View>
          )}

          {current.ai && (
            <View style={{ marginTop: 16 }}>
              <Notice>
                {current.uncheckedRecipe === recipe ? "The second check didn't finish, so this recipe was not double-checked. " : ""}
                Made with AI. Check every ingredient and allergen before you cook or serve it. Something wrong? Use &quot;Report this
                recipe&quot; below.
              </Notice>
            </View>
          )}
          {mine ? (
            <Text style={[type.muted, { marginTop: 16 }]}>Your own recipe, in My Recipes. Tap Edit to change it.</Text>
          ) : (
            <>
              <Text style={[type.muted, { marginTop: 16 }]}>
                This is a representative recipe for this {kind === "cocktail" ? "drink" : "dish"}, not the exact recipe from the restaurant
                or bar.
              </Text>

              <View style={{ marginTop: 16 }}>
                <ReportRecipe
                  key={`${kind}|${dishName}|${diet ?? ""}`}
                  kind={kind}
                  dish={dishName}
                  diet={diet}
                  recipe={recipe}
                  servings={servings}
                />
                {coverUri && /^https?:/.test(coverUri) && (
                  <ReportRecipe kind={kind} dish="Cover photo" result={`${dishName} · ${coverUri.split(/[?#]/)[0].split("/").pop()}`} />
                )}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

/**
 * "Not the right dish?": type its name instead. After a photo that couldn't be read (`correction`), the typed name
 * stands in for that photo and uses a free photo; on a recipe, it's a follow-up to the photo that worked.
 */
function ManualCorrection({ initialKind, correction = false }: { initialKind: Kind; correction?: boolean }) {
  const { set_current, current, recipe_requests } = useApp();
  const { colors, type } = useTheme();
  const [expanded, set_expanded] = useState(false);
  const [name, set_name] = useState("");
  const [kind, set_kind] = useState<Kind>(initialKind);
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  async function find_recipe() {
    const clean = name.trim();
    if (!clean || busy) return;
    set_busy(true);
    set_error(null);
    const active = recipe_requests.begin();
    try {
      // A dish Recipeak has opens its own recipe, with no AI request (and no free photo used).
      const dish = find_bundled_dish(kind, clean);
      const library = dish && bundled_recipe(dish);
      if (dish && library) {
        const localPhoto = await bundled_photo_uri(dish);
        if (!active()) return;
        set_current({
          status: "ready",
          kind,
          recipe: library,
          guesses: [{ name: dish.name, confidence: "high", image: NO_IMAGE }],
          selected: 0,
          image: NO_IMAGE,
          localPhoto,
          savedId: null,
          bundledId: dish.id,
        });
        set_expanded(false);
        return;
      }
      // Anything else asks first, like a photo of a dish Recipeak doesn't have: nothing is made or used until "yes".
      set_current({
        status: "ai-offer",
        kind,
        guesses: [{ name: clean, confidence: "high", image: NO_IMAGE }],
        typed: true,
        correction,
        previous: current,
      });
      set_expanded(false);
    } catch {
      if (!active()) return;
      set_error("Couldn't find that recipe. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  return (
    <View style={{ marginTop: 16 }}>
      {!expanded ? (
        <Button label="Not the right dish? Enter its name" variant="secondary" onPress={() => set_expanded(true)} />
      ) : (
        <>
          <Text style={type.body}>Enter the name of your meal or cocktail</Text>
          <TextInput
            accessibilityLabel="Dish or cocktail name"
            value={name}
            onChangeText={set_name}
            maxLength={120}
            placeholder="e.g. chicken parmesan"
            placeholderTextColor={colors.muted}
            style={{
              minHeight: 48,
              fontSize: 16,
              color: colors.text,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              padding: 16,
              marginVertical: 8,
            }}
          />
          <View style={{ flexDirection: "row" }}>
            <Chip label="Meal" selected={kind === "meal"} onPress={() => set_kind("meal")} />
            <Chip label="Cocktail" selected={kind === "cocktail"} onPress={() => set_kind("cocktail")} />
          </View>
          {error && <Notice tone="error">{error}</Notice>}
          <Button label="Find recipe" disabled={!name.trim()} busy={busy} onPress={find_recipe} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => set_expanded(false)} />
        </>
      )}
    </View>
  );
}

/** One of the closest matches, with its own cover photo. */
function MatchCard({ kind, guess, selected, onPress }: { kind: Kind; guess: Guess; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { api } = useApp();
  const { uri } = useDishImage(api, kind, guess.name, guess.image);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={guess.name}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.match, selected && styles.matchSelected, pressed_style(pressed)]}
    >
      <View style={styles.matchImage}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <RecipeCover id={guess.name} title={guess.name} kind={kind} height={64} width={64} />
        )}
      </View>
      <Text style={[styles.matchName, selected && { color: colors.accentInk }]} numberOfLines={2}>
        {guess.name}
      </Text>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={type.label}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  small,
  size: wanted,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  small?: boolean;
  /** A smaller button for a narrow phone's recipe bar. */
  size?: number;
}) {
  const styles = useThemedStyles(create_styles);
  const size = wanted ?? (small ? 44 : 46);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.round, { width: size, height: size, borderRadius: size / 2 }, pressed_style(pressed)]}
    >
      <Ionicons name={icon} size={small ? 22 : 26} color="#FFFFFF" />
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    handle: {
      position: "absolute",
      top: 8,
      alignSelf: "center",
      width: 44,
      height: 5,
      borderRadius: 3,
      backgroundColor: "rgba(255,255,255,0.4)",
      zIndex: 2,
    },
    cover: { backgroundColor: colors.surface, overflow: "hidden" },
    placeholder: { backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
    creating: { position: "absolute", bottom: 14, flexDirection: "row", alignItems: "center", gap: 8 },
    aiLabel: {
      position: "absolute",
      left: 12,
      bottom: 12,
      maxWidth: "75%",
      backgroundColor: "rgba(0,0,0,0.55)",
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    aiLabelText: { color: "#E4E4E7", fontSize: 12 },
    body: { paddingHorizontal: 20 },
    findingRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20, marginBottom: 16 },
    skeleton: { height: 16, borderRadius: 8, backgroundColor: colors.surface, marginBottom: 12 },
    kicker: { color: colors.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginTop: 16 },
    title: { color: colors.text, fontSize: 28, ...serif, marginTop: 4 },
    matches: { flexDirection: "row", gap: 12, marginTop: 12 },
    match: { flex: 1, borderRadius: 14, padding: 8, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: "transparent" },
    matchSelected: { borderColor: colors.accentInk },
    matchImage: {
      aspectRatio: 1,
      borderRadius: 10,
      overflow: "hidden",
      backgroundColor: colors.raised,
      alignItems: "center",
      justifyContent: "center",
    },
    matchName: { color: colors.text, fontSize: 14, fontWeight: "600", marginTop: 8, minHeight: 34 },
    stats: { flexDirection: "row", marginTop: 20, backgroundColor: colors.surface, borderRadius: 18, paddingVertical: 16 },
    stat: { flex: 1, alignItems: "center" },
    statValue: { color: colors.text, fontSize: 16, fontWeight: "600", marginTop: 4 },
    totalTime: { color: colors.muted, fontSize: 14, marginTop: 8, textAlign: "center" },
    versionStack: { flexDirection: "column", alignItems: "flex-start", paddingVertical: 4 },
    versionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    glance: { flexDirection: "row", flexWrap: "wrap", gap: 8, minHeight: 44, alignItems: "center", alignSelf: "flex-start", marginTop: 12 },
    glancePill: { backgroundColor: colors.raised, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
    glanceText: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: "600" },
    wrap: { flexDirection: "row", flexWrap: "wrap" },
    serve: {
      flexDirection: "row",
      gap: 12,
      alignItems: "center",
      marginTop: 20,
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
    },
    ingredient: {
      flexDirection: "row",
      gap: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    amount: { color: colors.text, fontSize: 16, fontWeight: "700", minWidth: 76 },
    step: { flexDirection: "row", gap: 16, marginBottom: 20 },
    tip: { flexDirection: "row", gap: 12, marginBottom: 12 },
    stepNumber: { color: colors.muted, fontSize: 24, lineHeight: 28, fontFamily: fonts.displayMedium, minWidth: 36 },
    shareTip: { position: "absolute", left: 16, right: 16 },
    topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
    round: { backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
    bottomBar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      gap: 8,
      paddingHorizontal: 16,
      paddingTop: 12,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    bottomRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    bottomStack: { flexDirection: "column", gap: 8 },
    actionsStack: { alignSelf: "stretch" },
    statusBand: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colors.background },
    stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
    servings: { color: colors.text, fontSize: 16, fontWeight: "600", minWidth: 74, textAlign: "center" },
    servingsTight: { minWidth: 40 },
    save: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      // Neutral: "Start cooking" is the page's one primary button (palette.ts).
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: shape.control,
      minHeight: 48,
      paddingHorizontal: 20,
    },
    // The word under the icon, so the button keeps its word on phone widths.
    saveCompact: { flexDirection: "column", gap: 0, paddingHorizontal: 12, paddingVertical: 2 },
    saveWordCompact: { fontSize: 12, lineHeight: 16 },
    actionsRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
    start: {
      minHeight: 48,
      paddingHorizontal: 16,
      borderRadius: shape.action,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 1,
    },
    startText: { color: colors.accentText, fontSize: 16, fontWeight: "700", textAlign: "center" },
    actionRow: { flexDirection: "row", alignItems: "stretch", marginTop: 16, gap: 8 },
    ingredientsHead: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
    saved: { backgroundColor: colors.raised, borderColor: colors.raised },
    saveText: { color: colors.text, fontSize: 16, fontWeight: "700" },
  });
