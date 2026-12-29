import { ReportRecipe } from "../recipes/ReportRecipe";
// "Add from a photo" on the Pantry screen (Premium, checked again by the server): a photo of the fridge, pantry or
// shopping. The ingredients seen can be added to the pantry (each ticked by the person, since a photo can be misread),
// and the dish ideas open like any recipe. The photo isn't kept.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { CameraSheet, type Photo } from "../camera/CameraSheet";
import { usePremium } from "../paywall/usePremium";
import { prepare_photo } from "../photos/prepare";
import { bundled_photo_uri, bundled_recipe, find_bundled_dish } from "../recipes/bundled";
import { NO_IMAGE, type PantryIdea, type PantryIdeas } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export function PantryPhoto({
  on_add_ingredients,
  on_add_missing,
}: {
  /** Adds the ticked ingredients to the pantry. */
  on_add_ingredients: (names: string[]) => Promise<void>;
  /** Adds an idea's missing ingredients to the shopping list. */
  on_add_missing: (names: string[], title: string) => Promise<void>;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { api, set_current } = useApp();
  const { premium, require_premium } = usePremium();
  const [camera, set_camera] = useState(false);
  const [busy, set_busy] = useState(false);
  const [found, set_found] = useState<Extract<PantryIdeas, { kind: "food" }> | null>(null);
  const [ticked, set_ticked] = useState<string[]>([]);
  const [problem, set_problem] = useState<string | null>(null);
  // An answer that arrives after the person left, or sent another photo, is ignored.
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current += 1;
    },
    [],
  );

  async function open_camera() {
    try {
      if (await require_premium("pantry")) set_camera(true);
    } catch (error) {
      set_problem((error as Error).message || "Couldn't check your Premium status. Check your connection and try again.");
    }
  }

  async function send(photo: Photo) {
    set_camera(false);
    const mine = ++request.current;
    set_busy(true);
    set_problem(null);
    set_found(null);
    try {
      const { dataUrl } = await prepare_photo(photo.uri, photo.width, photo.height);
      const reply = await api.pantry(dataUrl);
      if (mine !== request.current) return;
      if (reply.kind === "not_food")
        set_problem(
          reply.reason === "unusable"
            ? "That photo was too dark or blurry to see. Please try another one."
            : "That doesn't look like food. Try a photo of your fridge, pantry or shopping.",
        );
      else {
        set_found(reply);
        set_ticked(reply.ingredients);
      }
    } catch (error) {
      if (mine !== request.current) return;
      if (error instanceof ApiError && error.needsUpgrade) router.push({ pathname: "/upgrade", params: { reason: "pantry" } });
      else set_problem(error instanceof ApiError ? error.message : "That photo couldn't be read. Please try another one.");
    } finally {
      if (mine === request.current) set_busy(false);
    }
  }

  async function open(idea: PantryIdea) {
    const guesses = [{ name: idea.name, confidence: "high" as const, image: NO_IMAGE }];
    const dish = find_bundled_dish(idea.kind, idea.name);
    const recipe = dish && bundled_recipe(dish);
    if (dish && recipe) {
      set_current({
        status: "ready",
        kind: idea.kind,
        recipe,
        guesses: [{ ...guesses[0], name: dish.name }],
        selected: 0,
        image: NO_IMAGE,
        localPhoto: await bundled_photo_uri(dish),
        savedId: null,
        bundledId: dish.id,
        picked: true,
      });
    } else set_current({ status: "ai-offer", kind: idea.kind, guesses, typed: true });
    router.push("/recipe");
  }

  return (
    <View>
      {problem && <Notice tone="error">{problem}</Notice>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={found ? "Try another photo" : "Add from a photo"}
        accessibilityHint={
          premium === false
            ? "Premium. Finds ingredients in a photo for you to review and add"
            : "Finds ingredients in a photo for you to review and add"
        }
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={() => void open_camera()}
        style={styles.photoLink}
      >
        <Ionicons name="camera-outline" size={20} color={colors.muted} accessible={false} />
        <Text style={[type.body, { flexShrink: 1, textDecorationLine: "underline" }]}>
          {busy ? "Looking at what you have…" : found ? "Try another photo" : "Add from a photo"}
        </Text>
        {premium === false && <Text style={type.muted}>Premium</Text>}
      </Pressable>
      {found && (
        <View style={styles.box}>
          <Text style={type.body}>{"Tick what's really there, then add it. A photo can miss or misread things."}</Text>
          <View style={styles.wrap}>
            {found.ingredients.map((name) => {
              const on = ticked.includes(name);
              return (
                <Pressable
                  key={name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={name}
                  onPress={() => set_ticked(on ? ticked.filter((n) => n !== name) : [...ticked, name])}
                  style={[styles.tick, on && { borderColor: colors.accentInk }]}
                >
                  <Ionicons
                    name={on ? "checkbox" : "square-outline"}
                    size={18}
                    color={on ? colors.accentInk : colors.muted}
                    accessible={false}
                  />
                  <Text style={type.body}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Button
            label={ticked.length ? `Add ${ticked.length} to my pantry` : "Add to my pantry"}
            disabled={!ticked.length}
            onPress={() => void on_add_ingredients(ticked).then(() => set_ticked([]))}
          />
          {found.ingredients.length > 0 && <ReportRecipe dish="Pantry ingredients" kind="meal" result={found.ingredients.join(", ")} />}
          <Text style={type.heading} accessibilityRole="header">
            Ideas from the photo
          </Text>
          {found.ideas.map((idea) => (
            <View key={`${idea.kind}|${idea.name}`} style={styles.idea}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${idea.name}`} onPress={() => void open(idea)}>
                <Text style={[type.body, { fontWeight: "600" }]}>{idea.name}</Text>
                {!!idea.uses.length && <Text style={type.muted}>Uses {idea.uses.join(", ")}</Text>}
                <Text style={type.muted}>{idea.missing.length ? `Also needs ${idea.missing.join(", ")}` : "Nothing else to buy"}</Text>
              </Pressable>
              {!!idea.missing.length && (
                <Button
                  label="Add what's missing to my list"
                  variant="secondary"
                  onPress={() => void on_add_missing(idea.missing, idea.name)}
                />
              )}
            </View>
          ))}
          {found.ideas.length > 0 && <ReportRecipe dish="Pantry ideas" kind="meal" result={JSON.stringify(found.ideas)} />}
        </View>
      )}
      <CameraSheet
        visible={camera}
        onClose={() => set_camera(false)}
        onPhoto={(photo) => void send(photo)}
        confirm_label="Find ingredients"
        footnote="Fridge, pantry or shopping"
      />
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    photoLink: {
      minHeight: 44,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      alignSelf: "flex-start",
      maxWidth: "100%",
      paddingVertical: 8,
    },
    box: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 8 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
    tick: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    idea: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  });
