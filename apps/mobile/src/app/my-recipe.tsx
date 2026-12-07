// "Your recipe": the person adds one of their own recipes to Saved, or changes one they added. The free plan can add
// up to 3 (FREE_OWN_RECIPES) and Premium any number; ones already added can always be changed. Reading a recipe from a
// photo of a recipe card or cookbook page uses AI: on the free plan it uses one of the free photo scans (counted by the
// server), and it is unlimited with Premium. Their recipes show under "My Recipes" in Saved and work like any saved recipe (meal plan, shopping list,
// Portion log), with allergens and diet labels from the ingredients. Opened with `id` to change one, and with
// `scan=1` to start with the card camera.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { CameraSheet, type Photo } from "../camera/CameraSheet";
import { useCamera } from "../camera/CameraProvider";
import { FREE_OWN_RECIPES } from "../paywall/plans";
import { usePremium } from "../paywall/usePremium";
import { prepare_photo } from "../photos/prepare";
import { ingredient_allergens, MAJOR_ALLERGENS } from "../recipes/allergenRisk";
import { DRINK_ALLERGENS, EMPTY_FORM, form_from_recipe, form_problem, recipe_from_form, type OwnRecipeForm } from "../saved/ownRecipe";
import { saved_as_current } from "../saved/savedCover";
import { OwnRecipeLimitError } from "../saved/savedRecipes";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

type CameraFor = "card" | "photo" | null;

export default function MyRecipeScreen() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const { api, saved, saved_sync, set_current } = useApp();
  const { premium, check } = usePremium();
  const { photosLeft, refresh_allowance } = useCamera();
  // How many own recipes there are, so a free account at its limit is told before typing one in.
  const [own_count, set_own_count] = useState<number | null>(null);
  const params = useLocalSearchParams<{ id?: string; scan?: string }>();
  const editing_id = typeof params.id === "string" && params.id ? params.id : null;
  const [form, set_form] = useState<OwnRecipeForm>(EMPTY_FORM);
  const [loaded, set_loaded] = useState(editing_id === null);
  // The photo on screen: a new one to keep, the one it was saved with, or none. `changed` says whether to save it.
  const [photo, set_photo] = useState<{ uri: string | null; changed: boolean }>({ uri: null, changed: false });
  const [camera, set_camera] = useState<CameraFor>(null);
  const [reading, set_reading] = useState(false);
  const [card_problem, set_card_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);
  const [confirm_delete, set_confirm_delete] = useState(false);
  const [other_open_choice, set_other_open] = useState(false);
  const request = useRef(0);
  const in_flight = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (!editing_id) return;
    let live = true;
    void saved
      .find(editing_id)
      .then((item) => {
        if (!live) return;
        if (item?.mine) {
          set_form(form_from_recipe(item.kind, item.recipe));
          set_photo({ uri: item.photo_uri, changed: false });
        } else set_problem("That recipe is no longer in Saved.");
        set_loaded(true);
      })
      .catch(() => live && (set_problem("Couldn't open that recipe. Please try again."), set_loaded(true)));
    return () => {
      live = false;
    };
  }, [saved, editing_id]);
  // Whether this form is still open: a reply that arrives after it closes never opens a recipe or moves the screen.
  const open = useRef(true);
  useEffect(
    () => () => {
      request.current += 1;
      open.current = false;
    },
    [],
  );

  const asked_scan = useRef(false);
  useEffect(() => {
    if (params.scan === "1" && !editing_id && !asked_scan.current) {
      asked_scan.current = true;
      start_card();
    }
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (change: Partial<OwnRecipeForm>) => {
    set_problem(null);
    set_form((f) => ({ ...f, ...change }));
  };

  useEffect(() => {
    if (editing_id) return;
    let live = true;
    void saved
      .list()
      .then((list) => live && set_own_count(list.filter((s) => s.mine).length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [saved, editing_id]);

  function start_card() {
    set_card_problem(null);
    // Free scans used up: Premium reads as many as they like.
    if (photosLeft === 0) router.push({ pathname: "/upgrade", params: { reason: "photos" } });
    else set_camera("card");
  }

  async function read_card(shot: Photo) {
    // One card at a time: the camera closes as soon as the photo is sent, and the button shows it's being read.
    if (in_flight.current) return;
    in_flight.current = true;
    set_camera(null);
    const mine = ++request.current;
    set_reading(true);
    set_card_problem(null);
    try {
      const { dataUrl } = await prepare_photo(shot.uri, shot.width, shot.height);
      const reply = await api.recipe_card(dataUrl);
      // A free scan was used (or given back): the count on Home, the camera and here follows.
      if (reply.free_photos_left !== null) refresh_allowance();
      if (mine !== request.current) return;
      // A problem shows under "Read a recipe card", where it can be read.
      if (reply.kind === "not_recipe") {
        set_card_problem(
          reply.reason === "unusable"
            ? "That photo was too dark or blurry to read. Try again in good light, with the whole recipe in the frame."
            : "That doesn't look like a recipe. Try a photo of a recipe card or a cookbook page.",
        );
        return;
      }
      set_form(form_from_recipe(reply.dish_kind, reply.recipe));
      set_problem(null);
      set_note("Read from your photo. Check it against your recipe, fix anything that's wrong, then save.");
      scroll.current?.scrollTo({ y: 0, animated: true });
    } catch (error) {
      if (mine !== request.current) return;
      if (error instanceof ApiError && error.needsUpgrade) {
        refresh_allowance();
        router.push({ pathname: "/upgrade", params: { reason: "photos" } });
      } else if (error instanceof ApiError && error.status === 404)
        // A server without card reading (an older one): say so plainly instead of "Not found."
        set_card_problem("Reading recipe cards isn't available right now. You can still type your recipe in.");
      else set_card_problem(error instanceof ApiError ? error.message : "That photo couldn't be read. Please try another one.");
    } finally {
      in_flight.current = false;
      if (mine === request.current) set_reading(false);
    }
  }

  async function use_photo(shot: Photo) {
    set_camera(null);
    try {
      const { fileUri } = await prepare_photo(shot.uri, shot.width, shot.height);
      set_photo({ uri: fileUri, changed: true });
    } catch {
      set_problem("Couldn't use that photo. Please try another one.");
    }
  }

  async function save() {
    if (saving) return;
    const missing = form_problem(form);
    if (missing) {
      set_problem(missing);
      return;
    }
    set_saving(true);
    set_problem(null);
    try {
      // The free limit is checked only when adding. A free answer is checked with the server, so someone who has just
      // upgraded on the paywall can save; a plan that can't be checked at all counts as free.
      // Under the free limit there is nothing to check, so saving never waits on the server.
      const own = editing_id || premium === true ? 0 : (await saved.list()).filter((s) => s.mine).length;
      const no_limit =
        editing_id || premium === true || own < FREE_OWN_RECIPES
          ? true
          : await api.allowance().then(
              (a) => a.premium,
              () => check().catch(() => false),
            );
      // Closed before the plan was known: nothing is saved.
      if (!open.current) return;
      const entry = await saved.save_own(form.kind, recipe_from_form(form), {
        ...(no_limit ? {} : { limit: FREE_OWN_RECIPES }),
        ...(editing_id ? { id: editing_id } : {}),
        ...(photo.changed ? { photo_uri: photo.uri } : {}),
      });
      if (premium) void saved_sync?.sync().catch(() => {});
      const opened = await saved_as_current(entry);
      // Saved either way; only a form that is still open opens the recipe.
      if (!open.current) return;
      set_current(opened);
      // The recipe opens in place of this form, so Back goes to where the person was before.
      if (editing_id) router.back();
      else router.replace("/recipe");
    } catch (error) {
      if (!open.current) return;
      if (error instanceof OwnRecipeLimitError) {
        // The form stays as typed, so it can be saved after upgrading.
        set_problem(error.message);
        router.push({ pathname: "/upgrade", params: { reason: "own_recipes" } });
        return;
      }
      set_problem((error as Error).message || "Couldn't save your recipe. Please try again.");
    } finally {
      set_saving(false);
    }
  }

  async function remove() {
    if (!editing_id) return;
    try {
      await saved.remove(editing_id);
      if (premium) void saved_sync?.sync().catch(() => {});
      if (!open.current) return;
      router.navigate({ pathname: "/saved", params: { section: "saved", at: String(Date.now()) } });
    } catch {
      set_problem("Couldn't delete your recipe. Please try again.");
    }
  }

  const title = editing_id ? "Edit your recipe" : "Add your recipe";
  // What the ingredients typed so far name, worked out the same way as on saving.
  const detected = ingredient_allergens(recipe_from_form(form));
  // "Other" stays open while it has something written in.
  const other_open = other_open_choice || form.other_allergens.trim() !== "";
  const drink = form.kind === "cocktail";
  // A drink lists the few allergens drinks have, plus any its ingredients name or the cook ticked; a meal lists all nine.
  const allergen_choices = drink
    ? MAJOR_ALLERGENS.filter((a) => DRINK_ALLERGENS.includes(a) || detected.has(a) || form.allergens.includes(a))
    : MAJOR_ALLERGENS;
  const at_limit = !editing_id && premium === false && own_count !== null && own_count >= FREE_OWN_RECIPES;
  if (!loaded)
    return (
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <Stack.Screen options={{ title }} />
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading your recipe" />
      </View>
    );

  const field = (label: string, key: keyof OwnRecipeForm, options: { placeholder?: string; lines?: number; hint?: string } = {}) => (
    <View style={{ marginTop: 14 }}>
      <Text style={type.label}>{label.toUpperCase()}</Text>
      {options.hint && <Text style={[type.muted, { marginTop: 2 }]}>{options.hint}</Text>}
      <TextInput
        value={String(form[key])}
        onChangeText={(text) => update({ [key]: text } as Partial<OwnRecipeForm>)}
        placeholder={options.placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        accessibilityHint={options.hint}
        multiline={Boolean(options.lines)}
        textAlignVertical={options.lines ? "top" : "center"}
        style={[styles.input, options.lines ? { minHeight: options.lines * 24 + 24 } : null]}
        maxLength={options.lines ? 8000 : 600}
      />
    </View>
  );
  const number_field = (label: string, key: "servings" | "prep_minutes" | "cook_minutes") => (
    <View style={{ flex: 1 }}>
      <Text style={type.label}>{label.toUpperCase()}</Text>
      <TextInput
        value={form[key]}
        onChangeText={(text) => update({ [key]: text.replace(/[^0-9]/g, "").slice(0, 4) })}
        keyboardType="number-pad"
        placeholder="0"
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        style={styles.input}
      />
    </View>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title }} />
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
      >
        {!editing_id && (
          <>
            {/* One compact row: a photo of a recipe card or cookbook page fills in the form. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Read a recipe card"
              accessibilityHint="Takes a photo of a recipe card or cookbook page and fills in the form"
              accessibilityState={{ busy: reading, disabled: reading }}
              disabled={reading}
              onPress={start_card}
              style={({ pressed }) => [styles.cardRow, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="camera-outline" size={20} color={colors.accentInk} accessible={false} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Read a recipe card</Text>
                <Text style={type.muted} numberOfLines={1}>
                  {typeof photosLeft === "number"
                    ? photosLeft > 0
                      ? `Uses 1 free scan (${photosLeft} left)`
                      : "Free scans used: unlimited with Premium"
                    : "Fill this in from a photo"}
                </Text>
              </View>
              {reading ? (
                <ActivityIndicator color={colors.accentInk} accessible={false} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
              )}
            </Pressable>
            {card_problem && camera === null && <Notice tone="error">{card_problem}</Notice>}
          </>
        )}
        {at_limit && (
          <Notice>
            {`Free accounts can add ${FREE_OWN_RECIPES} of their own recipes, and you've added ${own_count}. You can still change those. Premium keeps all your family recipes, backed up.`}
          </Notice>
        )}
        {note && <Notice>{note}</Notice>}

        <Text style={[type.label, { marginTop: 16 }]}>THIS IS A</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip
            label="Meal"
            selected={form.kind === "meal"}
            onPress={() =>
              update({ kind: "meal", ...(form.kind === "cocktail" && form.servings === "1" ? { servings: EMPTY_FORM.servings } : {}) })
            }
          />
          <Chip
            label="Drink"
            selected={form.kind === "cocktail"}
            // A drink is usually made one at a time: a serving count left at the meal default becomes 1.
            onPress={() => update({ kind: "cocktail", ...(form.servings === EMPTY_FORM.servings ? { servings: "1" } : {}) })}
          />
        </View>
        {form.kind === "cocktail" && (
          <View style={styles.chips} accessibilityLabel="Does it have alcohol?">
            <Chip label="Has alcohol" selected={form.alcoholic} onPress={() => update({ alcoholic: true })} />
            <Chip label="Alcohol-free" selected={!form.alcoholic} onPress={() => update({ alcoholic: false })} />
          </View>
        )}

        {field("Name", "title", { placeholder: drink ? "e.g. Grandpa's Old Fashioned" : "e.g. Nana's chicken soup" })}
        {field("Description (optional)", "description", { placeholder: "A sentence about it" })}
        {form.kind === "cocktail" && (
          <>
            {field("Glass (optional)", "glass", { placeholder: "e.g. Rocks glass" })}
            {field("Garnish (optional)", "garnish", { placeholder: "e.g. Orange peel" })}
            {form.alcoholic &&
              field("Alcohol-free version (optional)", "non_alcoholic_version", { placeholder: "How to make it without alcohol" })}
          </>
        )}
        <View style={[styles.row, { marginTop: 14 }]}>
          {number_field("Serves", "servings")}
          {number_field("Prep minutes", "prep_minutes")}
          {number_field("Cook minutes", "cook_minutes")}
        </View>
        {field("Ingredients", "ingredients", {
          lines: 6,
          hint: "One per line, amount first, e.g. 1 1/2 cups flour",
          placeholder: drink
            ? "2 oz bourbon\n1 tsp simple syrup\n2 dashes bitters"
            : "2 cups chicken broth\n1 onion, chopped\nSalt to taste",
        })}
        {field("Steps", "steps", {
          lines: 6,
          hint: "One step per line",
          placeholder: drink
            ? "Stir everything with ice until cold.\nStrain into a glass over a large cube."
            : "Heat the oil in a large pot.\nAdd the onion and cook until soft.",
        })}
        {field("Notes (optional)", "note", { lines: 2, placeholder: "Tips, swaps, where it's from" })}

        <Text style={[type.label, { marginTop: 18 }]}>ALLERGENS</Text>
        <Text style={[type.muted, { marginTop: 2 }]}>
          {drink
            ? "Ones your ingredients name are ticked for you. Tick any others, or add one under Other."
            : "Ones your ingredients name are ticked for you. Tick any others it contains, like fish for hake."}
        </Text>
        <View style={styles.chips}>
          {allergen_choices.map((allergen) => {
            const found = detected.has(allergen);
            const name = allergen[0].toUpperCase() + allergen.slice(1);
            return (
              <Chip
                key={allergen}
                label={found ? `${name} (in ingredients)` : name}
                selected={found || form.allergens.includes(allergen)}
                onPress={() => {
                  if (found) return;
                  update({
                    allergens: form.allergens.includes(allergen)
                      ? form.allergens.filter((a) => a !== allergen)
                      : [...form.allergens, allergen],
                  });
                }}
              />
            );
          })}
          <Chip label="Other" selected={other_open} onPress={() => set_other_open(!other_open)} />
        </View>
        {other_open && (
          <TextInput
            value={form.other_allergens}
            onChangeText={(text) => update({ other_allergens: text })}
            placeholder="e.g. sulfites, celery"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Other allergens"
            accessibilityHint="Separate more than one with commas"
            style={styles.input}
            maxLength={100}
          />
        )}

        <Text style={[type.label, { marginTop: 18 }]}>PHOTO (OPTIONAL)</Text>
        <View style={styles.photoRow}>
          {photo.uri ? (
            <Image source={{ uri: photo.uri }} style={styles.photo} accessibilityLabel={`Photo of ${form.title || "your recipe"}`} />
          ) : (
            <View style={[styles.photo, styles.noPhoto]}>
              <Ionicons name="image-outline" size={28} color={colors.muted} accessible={false} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Pressable accessibilityRole="button" onPress={() => set_camera("photo")} style={styles.textLink}>
              <Text style={styles.linkText}>{photo.uri ? "Change photo" : "Add a photo"}</Text>
            </Pressable>
            {photo.uri && (
              <Pressable accessibilityRole="button" onPress={() => set_photo({ uri: null, changed: true })} style={styles.textLink}>
                <Text style={[styles.linkText, { color: colors.muted }]}>Remove photo</Text>
              </Pressable>
            )}
          </View>
        </View>

        <Text style={[type.muted, { marginTop: 16 }]}>
          {'Diet labels are worked out from your ingredients, so name each one ("chicken broth", "cheddar").'}
        </Text>
        {problem && (
          <View accessibilityLiveRegion="polite">
            <Notice tone="error">{problem}</Notice>
          </View>
        )}
        <Button label={editing_id ? "Save changes" : "Save to My Recipes"} busy={saving} onPress={() => void save()} />

        {editing_id &&
          (confirm_delete ? (
            <View style={styles.confirm} accessibilityLiveRegion="polite">
              <Text style={type.body} accessibilityRole="alert">
                {`Delete "${form.title || "this recipe"}"? This can't be undone.`}
              </Text>
              <Button label="Cancel" variant="secondary" onPress={() => set_confirm_delete(false)} />
              <Button label="Yes, delete it" onPress={() => void remove()} />
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete recipe"
              accessibilityHint="Asks before deleting"
              onPress={() => {
                set_confirm_delete(true);
                // The question opens below the button: bring it into view.
                setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
              }}
              style={styles.deleteLink}
            >
              <Text style={[type.body, { color: colors.danger, fontWeight: "600" }]}>Delete recipe</Text>
            </Pressable>
          ))}
      </ScrollView>
      <CameraSheet
        visible={camera !== null}
        onClose={() => set_camera(null)}
        onPhoto={(shot) => void (camera === "card" ? read_card(shot) : use_photo(shot))}
        confirm_label={camera === "card" ? "Read recipe" : "Use photo"}
        footnote={camera === "card" ? "Recipe card or cookbook page" : "A photo of your dish"}
      />
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    cardRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    cardTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
    textLink: { minHeight: 44, justifyContent: "center" },
    linkText: { color: colors.accentInk, fontSize: 16, fontWeight: "600" },
    chips: { flexDirection: "row", flexWrap: "wrap", marginTop: 8 },
    row: { flexDirection: "row", gap: 10 },
    input: {
      marginTop: 6,
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 10,
      color: colors.text,
      fontSize: 16,
    },
    photoRow: { flexDirection: "row", gap: 12, marginTop: 8, alignItems: "center" },
    photo: { width: 96, height: 96, borderRadius: 14 },
    noPhoto: { backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
    confirm: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
    deleteLink: { minHeight: 44, justifyContent: "center", alignSelf: "center", marginTop: 12 },
  });
