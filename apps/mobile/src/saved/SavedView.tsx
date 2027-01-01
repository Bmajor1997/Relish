// The Saved section of the Kitchen tab: saved recipes with search, meal/drink filters and folders (Premium), synced
// with the account for Premium and restored read-only without it.
import { KitchenHeader, KitchenSheet } from "../ui/KitchenHeader";
import { ActionRow } from "../ui/ActionRow";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState, type ComponentRef } from "react";
import { FlatList, Pressable, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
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
import { focus_on } from "../ui/a11yFocus";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { EmptyState } from "../ui/EmptyState";
import { ListPlaceholder } from "../ui/ListPlaceholder";

const FILTERS: { value: SavedFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "meal", label: "Meals" },
  { value: "cocktail", label: "Drinks" },
  { value: "mine", label: "My Recipes" },
];

const MOVE_FAILED = "Couldn't move every recipe. Please try again.";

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
  // The recipes the folder sheet is open for, and the ones chosen so far while choosing several (null: not choosing).
  const [moving, set_moving] = useState<SavedRecipe[] | null>(null);
  const [chosen, set_chosen] = useState<string[] | null>(null);
  const [filtering, set_filtering] = useState(false);
  const filter_button = useRef<ComponentRef<typeof Pressable>>(null);
  const close_filters = () => {
    set_filtering(false);
    setTimeout(() => focus_on(filter_button.current), 0);
  };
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
  // Leaving Saved ends choosing, so coming back never finds cards that don't open.
  useFocusEffect(useCallback(() => () => set_chosen(null), []));

  async function with_folders(next: () => void) {
    try {
      if (await require_premium("folders")) next();
    } catch {
      set_sync_note("Couldn't check your Premium status. Check your connection and try again.");
    }
  }
  async function move(recipes: SavedRecipe[], to: string | null) {
    set_moving(null);
    try {
      for (const item of recipes) await saved.set_folder(item.id, to);
      set_chosen(null);
    } catch {
      // Choosing stays as it was, so the same recipes can be tried again.
      await reload();
      return set_sync_note(MOVE_FAILED);
    }
    await reload();
    void sync();
  }
  const chosen_items = (items ?? []).filter((item) => chosen?.includes(item.id));
  const toggle_chosen = (id: string) =>
    set_chosen((list) => (list?.includes(id) ? list.filter((other) => other !== id) : [...(list ?? []), id]));

  // Shares the text of every saved recipe (no photos), for example to keep a copy in notes or send to a friend.
  const sharing = useRef(false);
  async function share_all() {
    if (!items?.length || sharing.current) return;
    sharing.current = true;
    try {
      await Share.share({
        title: "My Relish recipes",
        message: items
          .map((item) => recipe_as_text(item.ai ? with_ingredient_allergens(item.recipe) : item.recipe, { mine: item.mine }))
          .join("\n\n—\n\n"),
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
  const total = items?.length ?? 0;
  const total_text = `${total} ${total === 1 ? "recipe" : "recipes"}`;
  // With a search, filter or folder on, the line says how many of them are shown: "1 of 2 recipes".
  const narrowed = filter !== "all" || !!query.trim() || shown_folder !== null;
  const cardWidth = (width - 20 * 2 - 12) / 2;

  const header = (
    <View>
      <KitchenHeader
        count={narrowed && total > 0 ? `${shown.length} of ${total_text}` : total_text}
        note={sync_note}
        help="Save recipes to find them here. Hold a recipe, or choose Select recipes, to organize your folders. Premium keeps Saved synced with your account."
        actions={[
          { title: "Add your own recipe", icon: "add", onPress: add_own },
          ...(items?.length
            ? [{ title: "Select recipes", icon: "checkmark-circle-outline", onPress: () => void with_folders(() => set_chosen([])) }]
            : []),
          ...(items?.length ? [{ title: "Share all saved recipes", icon: "share-outline", onPress: () => void share_all() }] : []),
        ]}
      />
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
            <Pressable
              ref={filter_button}
              testID="saved-filters"
              accessibilityRole="button"
              accessibilityLabel={filter === "all" ? "Filters" : "Filters, 1 on"}
              accessibilityHint="Shows only meals, drinks or your own recipes"
              accessibilityState={{ expanded: filtering }}
              onPress={() => set_filtering(true)}
              style={styles.filterButton}
            >
              <Ionicons name="options-outline" size={22} color={colors.text} accessible={false} />
            </Pressable>
          </View>
          {filter !== "all" && (
            <View style={styles.filters}>
              <Chip label={FILTERS.find((f) => f.value === filter)!.label} selected removable onPress={() => set_filter("all")} />
            </View>
          )}
          {folders.length > 0 && (
            <View style={styles.filters} accessibilityLabel="Folders">
              <Chip label="All folders" selected={shown_folder === null} onPress={() => set_folder(null)} />
              {folders.map((f) => (
                <Chip key={f} label={f} selected={shown_folder === f} onPress={() => set_folder(f)} />
              ))}
            </View>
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
      <View style={styles.screen}>
        <ListPlaceholder label="Loading your saved recipes" />
      </View>
    );
  }

  if (!items.length && !load_failed) {
    return (
      <View style={[styles.screen, { paddingHorizontal: 20 }]}>
        {header}
        <EmptyState icon="bookmark-outline" title="No saved recipes yet" body="Tap Save on a recipe to find it here again." />
        <Button label="Browse recipes" onPress={() => router.navigate({ pathname: "/explore", params: { open: String(Date.now()) } })} />
        <ActionRow icon="camera-outline" title="Open camera" onPress={open_camera} />
        <ActionRow icon="add" title="Add your own recipe" onPress={add_own} />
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
                <ActionRow icon="add" title="Add your own recipe" onPress={add_own} />
              </View>
            ) : (
              <Text style={[type.muted, { marginTop: 12 }]}>No saved recipes match that search.</Text>
            )
          ) : undefined
        }
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 32, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <SavedCard
            item={item}
            width={cardWidth}
            height={cardWidth * 1.25}
            on_long_press={() => void with_folders(() => set_moving([item]))}
            checked={chosen?.includes(item.id)}
            on_check={chosen ? () => toggle_chosen(item.id) : undefined}
          />
        )}
      />
      {chosen && (
        <View style={styles.chooseBar} testID="saved-choose-bar">
          {/* Said here too: the note at the top may be scrolled away. */}
          {sync_note === MOVE_FAILED && <Notice tone="error">{MOVE_FAILED}</Notice>}
          <Text style={[type.body, { fontWeight: "600" }]} accessibilityLiveRegion="polite">
            {chosen_items.length ? `${chosen_items.length} selected` : "Tap the recipes to move"}
          </Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Button label="Cancel" variant="secondary" onPress={() => set_chosen(null)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Move to folder" disabled={!chosen_items.length} onPress={() => set_moving(chosen_items)} />
            </View>
          </View>
        </View>
      )}
      {filtering && (
        <KitchenSheet title="Show" on_close={close_filters}>
          <View style={styles.filters}>
            {FILTERS.map((f) => (
              <Chip
                key={f.value}
                label={f.label}
                selected={filter === f.value}
                onPress={() => {
                  set_filter(f.value);
                  close_filters();
                }}
              />
            ))}
          </View>
        </KitchenSheet>
      )}
      {moving && (
        <FolderSheet
          title={moving.length === 1 ? moving[0].recipe.title : `${moving.length} recipes`}
          current={moving.every((item) => item.folder === moving[0].folder) ? (moving[0].folder ?? null) : undefined}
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
    search: {
      marginTop: 16,
      minHeight: 50,
      borderRadius: 14,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      gap: 12,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12 },
    filterButton: { minWidth: 48, minHeight: 48, marginRight: -12, alignItems: "center", justifyContent: "center" },
    chooseBar: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    filters: { flexDirection: "row", flexWrap: "wrap", marginTop: 16, marginBottom: 4 },
  });
