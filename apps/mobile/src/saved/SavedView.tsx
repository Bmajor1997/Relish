// The Saved section of the Kitchen tab: saved recipes with search, meal/drink filters and folders (Premium), synced
// with the account for Premium and restored read-only without it.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useApp } from "../AppContext";
import { useCamera } from "../camera/CameraProvider";
import { with_ingredient_allergens } from "../recipes/allergenRisk";
import { recipe_as_text } from "../recipes/format";
import { filter_saved, type SavedFilter } from "../recipes/search";
import type { SavedRecipe } from "../recipes/types";
import { usePremium } from "../paywall/usePremium";
import { FolderSheet } from "./FolderSheet";
import { SavedCard } from "./SavedCard";
import { SyncLimitError } from "./savedSync";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

const FILTERS: { value: SavedFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "meal", label: "Meals" },
  { value: "cocktail", label: "Drinks" },
  { value: "mine", label: "My Recipes" },
];

export function SavedView() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { saved, saved_sync } = useApp();
  const { open_camera } = useCamera();
  const { premium, require_premium } = usePremium();
  const { width } = useWindowDimensions();
  const [items, set_items] = useState<SavedRecipe[] | null>(null);
  const [query, set_query] = useState("");
  const [filter, set_filter] = useState<SavedFilter>("all");
  const [folder, set_folder] = useState<string | null>(null);
  const [moving, set_moving] = useState<SavedRecipe | null>(null);
  const [sync_note, set_sync_note] = useState<string | null>(null);
  // Saved couldn't be read from this phone. That is never shown as "no recipes": the screen says so and offers Try
  // again, and nothing saved is changed because of it.
  const [load_failed, set_load_failed] = useState(false);
  // Folders this account uses, most used first.
  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of items ?? []) if (s.folder) counts.set(s.folder, (counts.get(s.folder) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  }, [items]);

  const reload = useCallback(
    () =>
      saved.list().then(
        (list) => {
          set_items(list);
          set_load_failed(false);
        },
        () => set_load_failed(true),
      ),
    [saved],
  );
  // Premium keeps Saved with the account: a sync each time Saved opens brings in what another phone saved.
  // Without Premium, the recipes kept with the account still come back to this phone (read only, once a visit to
  // the app and account), so nothing saved is lost when Premium ends or on a new phone.
  const restored = useRef<object | null>(null);
  const restore = useCallback(async () => {
    if (premium !== false || !saved_sync || restored.current === saved_sync) return;
    restored.current = saved_sync;
    try {
      const added = await saved_sync.restore();
      if (added) {
        await reload();
        set_sync_note(
          `${added} ${added === 1 ? "recipe" : "recipes"} saved with your account ${added === 1 ? "is" : "are"} back on this phone.`,
        );
      }
    } catch {
      restored.current = null;
    }
  }, [premium, saved_sync, reload]);
  const sync = useCallback(async () => {
    if (premium === false) return restore();
    if (premium !== true || !saved_sync) return;
    try {
      await saved_sync.sync();
      set_sync_note("Synced with your account.");
      await reload();
    } catch (error) {
      await reload();
      set_sync_note(error instanceof SyncLimitError ? error.message : "Couldn't sync right now. Your recipes are safe on this phone.");
    }
  }, [premium, saved_sync, reload, restore]);
  useFocusEffect(
    useCallback(() => {
      void reload().then(() => sync());
    }, [reload, sync]),
  );

  async function start_move(item: SavedRecipe) {
    try {
      if (await require_premium("folders")) set_moving(item);
    } catch {
      set_sync_note("Couldn't check your plan. Please try again.");
    }
  }
  async function move(item: SavedRecipe, to: string | null) {
    set_moving(null);
    await saved.set_folder(item.id, to).catch(() => {});
    await reload();
    void sync();
  }

  // Shares the text of every saved recipe (no photos), for example to keep a copy in notes or send to a friend.
  const sharing = useRef(false);
  async function share_all() {
    if (!items?.length || sharing.current) return;
    sharing.current = true;
    try {
      await Share.share({
        title: "My Relish recipes",
        message: items.map((item) => recipe_as_text(item.ai ? with_ingredient_allergens(item.recipe) : item.recipe)).join("\n\n—\n\n"),
      });
    } catch {
      // Closing the share sheet isn't a problem worth a message.
    } finally {
      sharing.current = false;
    }
  }

  const add_own = () => router.push("/my-recipe");

  const shown_folder = folder !== null && folders.includes(folder) ? folder : null;
  const shown = useMemo(() => filter_saved(items ?? [], query, filter, shown_folder), [items, query, filter, shown_folder]);
  const cardWidth = (width - 20 * 2 - 12) / 2;

  const header = (
    <View>
      {!!items?.length && (
        <View style={styles.titleRow}>
          <Text style={[type.muted, { flex: 1 }]}>{`${items.length} saved ${items.length === 1 ? "recipe" : "recipes"}`}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add your own recipe"
            hitSlop={8}
            onPress={add_own}
            style={styles.addOwn}
          >
            <Ionicons name="add" size={20} color={colors.accentInk} accessible={false} />
            <Text style={[type.body, { color: colors.accentInk, fontWeight: "600" }]}>Add your own</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share all saved recipes"
            accessibilityHint="Shares the recipe text, without photos"
            hitSlop={8}
            onPress={() => void share_all()}
            style={styles.shareButton}
          >
            <Ionicons name="share-outline" size={22} color={colors.accentInk} />
          </Pressable>
        </View>
      )}
      {!!sync_note && <Text style={[type.muted, { marginTop: 8 }]}>{sync_note}</Text>}
      {load_failed && items !== null && (
        <View>
          <Notice tone="error">{"Couldn't refresh your saved recipes. What's shown may be out of date."}</Notice>
          <Button label="Try again" variant="secondary" onPress={() => void reload()} />
        </View>
      )}
      {!!items?.length && (
        <>
          <View style={styles.search}>
            <Ionicons name="search" size={20} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={set_query}
              placeholder="Search saved recipes"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              accessibilityLabel="Search saved recipes"
              returnKeyType="search"
              autoCorrect={false}
            />
          </View>
          <View style={styles.filters} accessibilityRole="tablist">
            {FILTERS.map((f) => (
              <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => set_filter(f.value)} />
            ))}
          </View>
          {folders.length > 0 && (
            <View style={styles.filters} accessibilityLabel="Folders">
              <Chip label="All folders" selected={shown_folder === null} onPress={() => set_folder(null)} />
              {folders.map((f) => (
                <Chip key={f} label={f} selected={shown_folder === f} onPress={() => set_folder(f)} />
              ))}
            </View>
          )}
          {premium === true && !folders.length && (
            <Text style={type.muted}>Tap the folder on a recipe, or hold the recipe, to put it in a folder.</Text>
          )}
        </>
      )}
    </View>
  );

  if (!items) {
    if (load_failed)
      return (
        <View style={[styles.screen, { paddingHorizontal: 20, paddingTop: 12 }]}>
          <Text style={type.heading} accessibilityRole="header">
            {"Couldn't load your saved recipes"}
          </Text>
          <Text style={type.muted} accessibilityRole="alert">
            {"Your recipes haven't been changed or removed. Please try again."}
          </Text>
          <Button label="Try again" onPress={() => void reload().then(() => sync())} />
        </View>
      );
    return (
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading your saved recipes" />
      </View>
    );
  }

  if (!items.length && !load_failed) {
    return (
      <View style={[styles.screen, { paddingHorizontal: 20 }]}>
        {header}
        <Text style={type.heading}>No saved recipes yet</Text>
        <Text style={type.muted}>Tap Save on a recipe to find it here again.</Text>
        <Button label="Browse recipes" onPress={() => router.navigate({ pathname: "/explore", params: { open: String(Date.now()) } })} />
        <Button label="Open camera" variant="secondary" onPress={open_camera} />
        <Button label="Add your own recipe" variant="secondary" onPress={add_own} />
      </View>
    );
  }

  return (
    <>
      <FlatList
        style={styles.screen}
        data={shown}
        keyExtractor={(item) => item.id}
        numColumns={2}
        ListHeaderComponent={header}
        ListEmptyComponent={
          items.length ? (
            filter === "mine" && !items.some((s) => s.mine) ? (
              <View style={{ marginTop: 12 }}>
                <Text style={type.muted}>{"Recipes you add yourself show here. Type one in, or read it from a recipe card."}</Text>
                <Button label="Add your own recipe" variant="secondary" onPress={add_own} />
              </View>
            ) : (
              <Text style={[type.muted, { marginTop: 12 }]}>No saved recipes match that search.</Text>
            )
          ) : undefined
        }
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <SavedCard
            item={item}
            width={cardWidth}
            height={cardWidth * 1.25}
            on_long_press={() => void start_move(item)}
            folders_locked={premium === false}
          />
        )}
      />
      {moving && (
        <FolderSheet
          title={moving.recipe.title}
          current={moving.folder ?? null}
          folders={folders}
          on_choose={(to) => void move(moving, to)}
          on_close={() => set_moving(null)}
        />
      )}
    </>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
    addOwn: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, paddingHorizontal: 8, marginRight: 4 },
    shareButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    search: {
      marginTop: 16,
      minHeight: 50,
      borderRadius: 14,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      gap: 10,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
    filters: { flexDirection: "row", flexWrap: "wrap", marginTop: 14, marginBottom: 4 },
  });
