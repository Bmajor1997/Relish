import { SegmentedTabs } from "../../ui/SegmentedTabs";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Ionicons from "@expo/vector-icons/Ionicons";
import { pressed_style } from "../../ui/pressed";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, Switch, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ALCOHOL_FREE_ROWS, is_dry_january, is_shelf_id, SHELVES, type ShelfId } from "../../recipes/shelves";
import { explore_collection_order, explore_sections, MIN_ROW_RECIPES } from "../../health/rows";
import { ROW_CARD_BADGE_LIMIT } from "../../health/rules";
import {
  DEFAULT_EXPLORE_FILTERS,
  explore_entries,
  explore_title,
  explore_results,
  filters_for_collection,
  filters_for_kind,
  SPIRITS,
  type ExploreFilters,
  type ExploreResult,
} from "../../recipes/exploreCatalog";
import { useOpenWallDish, useOpeningDiet } from "../../recipes/useOpenWallDish";
import { ExploreCard } from "../../explore/ExploreCard";
import { alcohol_free_entry } from "../../recipes/cardLabel";
import { useBookmarks } from "../../explore/useBookmarks";
import {
  active_filter_count,
  create_recent_searches,
  search_sections,
  search_suggestions,
  spelling_suggestions,
} from "../../explore/searchHelp";
import { focus_on } from "../../ui/a11yFocus";
import { KitchenSheet } from "../../ui/KitchenHeader";
import { plural_name } from "../../planner/shoppingList";
import { RecipeCover } from "../../ui/RecipeCover";
import { Chip, useTheme } from "../../ui/theme";
import { health_facts } from "../../health/facts";
import { goal_score, tilt_by_goals } from "../../health/goals";
import { useHealthSettings } from "../../health/useHealth";
import { VEGGIE_PACKED } from "../../health/copy";
import { useApp } from "../../AppContext";
import { pantry_keys, type PantryItem } from "../../planner/pantryInventory";
import { best_matches, coverage_text } from "../../planner/pantryMatch";
import { open_kitchen } from "../../planner/kitchen";

const recent_store = create_recent_searches(AsyncStorage);
const DIETS = ["vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free"] as const;
const ALCOHOL = [
  ["alcoholic", "Alcoholic"],
  ["alcohol-free", "Alcohol-free"],
  ["adaptable", "Has an alcohol-free version"],
] as const;
type Collection = { id: ShelfId; title: string; entries: ExploreResult[] };
type Block = {
  id: string;
  title?: string;
  /** A section heading: "For your goals", "Meals" or "Drinks". */
  section?: string;
  entries?: ExploreResult[];
  collection?: Collection;
  collections?: Collection[];
  /** The tabs and search bar, pinned at the top while the title scrolls away. */
  pinned?: true;
  /** Notes, suggestions and counts under the search bar. */
  intro?: true;
  /** Nothing matches: recovery options. */
  empty?: true;
};

/** "No active filters", "1 active filter", "2 active filters". */
export function active_filters_text(count: number): string {
  return count ? `${count} active ${count === 1 ? "filter" : plural_name("filter")}` : "No active filters";
}

const items_text = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

export default function ExploreScreen() {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 360 || fontScale > 1.3 ? 1 : 2;
  const tile = Math.floor((width - 40 - (columns === 2 ? 12 : 0)) / columns);
  const row_tile = Math.max(180, Math.min(width - 60, 220 * Math.min(fontScale, 1.5)));
  const open = useOpenWallDish();
  const meal_diet = useOpeningDiet()("meal");
  const entries = useMemo(() => explore_entries(meal_diet), [meal_diet]);
  const bookmarks = useBookmarks();
  const { pantry } = useApp();
  const [pantry_mode, set_pantry_mode] = useState(false);
  const [pantry_items, set_pantry_items] = useState<PantryItem[] | null>(null);
  const [pantry_failed, set_pantry_failed] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!pantry_mode) return;
      let live = true;
      set_pantry_failed(false);
      void (pantry?.list() ?? Promise.resolve([])).then(
        (items) => {
          if (live) set_pantry_items(items);
        },
        () => {
          if (live) {
            set_pantry_items(null);
            set_pantry_failed(true);
          }
        },
      );
      return () => {
        live = false;
        set_pantry_items(null);
      };
    }, [pantry, pantry_mode]),
  );
  const params = useLocalSearchParams<{ shelf?: string; search?: string; open?: string; pantry?: string }>();
  const filter_button = useRef<ComponentRef<typeof Pressable>>(null);
  function close_filters() {
    set_sheet(false);
    setTimeout(() => focus_on(filter_button.current), 0);
  }
  const [query, set_query] = useState("");
  const [filters, set_filters] = useState<ExploreFilters>(DEFAULT_EXPLORE_FILTERS);
  const [sheet, set_sheet] = useState(false);
  const [focused, set_focused] = useState(false);
  const [grid, set_grid] = useState(false);
  const [recent, set_recent] = useState<string[]>([]);
  const [opened_with, set_opened_with] = useState<string>();
  const search_box = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<Block>>(null);
  const asked = `${params.shelf ?? ""}|${params.search ?? ""}|${params.open ?? ""}|${params.pantry ?? ""}`;
  if (asked !== opened_with) {
    set_opened_with(asked);
    if (params.pantry) {
      set_pantry_mode(true);
      set_filters(DEFAULT_EXPLORE_FILTERS);
      set_query("");
      set_grid(false);
    } else if (is_shelf_id(params.shelf)) {
      set_pantry_mode(false);
      set_filters(filters_for_collection(filters, params.shelf));
      set_query("");
      set_grid(true);
    } else if (params.search || params.open) {
      set_pantry_mode(false);
      set_filters({ ...DEFAULT_EXPLORE_FILTERS, sort: filters.sort });
      set_query("");
      set_grid(false);
    }
  }
  useEffect(() => {
    if (params.search) search_box.current?.focus();
  }, [params.search]);
  useEffect(() => {
    void recent_store.list().then(set_recent);
  }, []);
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filters, query, meal_diet, pantry_mode]);
  const { goals, show_calories } = useHealthSettings();
  // Recommended order leans gently toward the person's health goals (none: unchanged). Search keeps its own order.
  const tilt = useMemo(
    () => (list: ExploreResult[], sort: ExploreFilters["sort"], searching: boolean) =>
      goals.length && sort === "recommended" && !searching
        ? tilt_by_goals(list, (entry) => goal_score(health_facts(entry.recipe, entry.dish.kind), goals))
        : list,
    [goals],
  );
  const filtered = useMemo(
    () => tilt(explore_results(entries, filters, query), filters.sort, !!query.trim()),
    [entries, filters, query, tilt],
  );
  const matches = useMemo(() => {
    if (!pantry_mode || !pantry_items?.length) return [];
    const alcohol_free = filters.collection && ALCOHOL_FREE_ROWS.includes(filters.collection);
    return best_matches(
      filtered.map((entry) => ({
        kind: entry.dish.kind,
        recipe: alcohol_free ? alcohol_free_entry(entry).recipe : entry.recipe,
        bundled_id: entry.dish.id,
      })),
      pantry_keys(pantry_items),
      { limit: Infinity },
    );
  }, [filtered, filters.collection, pantry_items, pantry_mode]);
  const match_labels = useMemo(() => new Map(matches.map((match) => [match.bundled_id, coverage_text(match)])), [matches]);
  const visible = useMemo(() => {
    if (!pantry_mode) return filtered;
    if (filters.sort !== "recommended") return filtered.filter((entry) => match_labels.has(entry.dish.id));
    const by_id = new Map(filtered.map((entry) => [entry.dish.id, entry]));
    return matches.flatMap((match) => {
      const entry = by_id.get(match.bundled_id ?? "");
      return entry ? [entry] : [];
    });
  }, [filtered, filters.sort, matches, match_labels, pantry_mode]);
  const january = is_dry_january(new Date());
  // Every collection with enough recipes, goal-matched ones first (health/rows.ts, shared with Home).
  const collections = useMemo(
    () =>
      explore_collection_order(Object.keys(SHELVES) as ShelfId[], goals, { show_calories, january })
        .map((id) => ({
          id,
          title: SHELVES[id].title,
          entries: tilt(explore_results(entries, filters_for_collection(DEFAULT_EXPLORE_FILTERS, id), ""), "recommended", false),
        }))
        .filter((collection) => collection.entries.length >= MIN_ROW_RECIPES),
    [entries, tilt, goals, show_calories, january],
  );
  // "For your goals", "Meals" and "Drinks", each collection once; any collection not shown as a row keeps a card at
  // the top (none today, so that block doesn't show).
  const sections = useMemo(() => {
    const by_id = new Map(collections.map((collection) => [collection.id, collection]));
    const grouped = explore_sections(goals, { show_calories, january }, (id) => by_id.has(id));
    const placed = new Set(grouped.flatMap((section) => section.rows));
    return {
      leftover: collections.filter((collection) => !placed.has(collection.id)),
      blocks: grouped.flatMap((section): Block[] => [
        { id: `section-${section.key}`, section: section.title },
        ...section.rows.map((id) => ({ id, collection: by_id.get(id)! })),
      ]),
    };
  }, [collections, goals, show_calories, january]);
  const count = active_filter_count(filters) + (pantry_mode ? 1 : 0);
  const curated = !pantry_mode && !grid && !query.trim() && filters.kind === "all" && !count;
  const suggestions = useMemo(() => (focused ? search_suggestions(entries, query) : []), [entries, query, focused]);
  const spellings = useMemo(() => (visible.length ? [] : spelling_suggestions(entries, query)), [entries, query, visible.length]);
  const popular = useMemo(
    () => ["chicken", "pasta", "tequila", "lime", "rice"].filter((term) => explore_results(entries, DEFAULT_EXPLORE_FILTERS, term).length),
    [entries],
  );
  const blocks: Block[] = curated
    ? [...(sections.leftover.length ? [{ id: "collections", collections: sections.leftover }] : []), ...sections.blocks]
    : (query.trim() && !pantry_mode ? search_sections(visible, query) : [{ title: "", entries: visible }]).flatMap(
        (section, section_index) => [
          ...(section.title ? [{ id: `heading-${section_index}`, title: section.title }] : []),
          ...Array.from({ length: Math.ceil(section.entries.length / columns) }, (_, index) => ({
            id: `${section_index}-${index}`,
            entries: section.entries.slice(index * columns, (index + 1) * columns),
          })),
        ],
      );
  const forget_route = () => router.setParams({ shelf: undefined, search: undefined, open: undefined, pantry: undefined });
  const patch = (next: Partial<ExploreFilters>) => set_filters((old) => ({ ...old, ...next }));
  const remember = (value: string) => {
    if (value.trim())
      void recent_store
        .add(value)
        .then(set_recent)
        .catch(() => {});
  };
  const run_search = (value: string) => {
    set_query(value);
    set_focused(false);
    search_box.current?.blur();
    remember(value);
  };
  // "Clear all" and "Clear filters" clear everything the filter badge counts, "Use my pantry" included.
  const reset = (clear_query = false) => {
    set_filters(DEFAULT_EXPLORE_FILTERS);
    set_pantry_mode(false);
    set_grid(false);
    forget_route();
    if (clear_query) set_query("");
  };
  const choose_collection = (id: ShelfId) => {
    set_pantry_mode(false);
    set_filters(filters_for_collection(DEFAULT_EXPLORE_FILTERS, id));
    set_query("");
    set_grid(true);
    set_focused(false);
    forget_route();
  };
  const heading = (title: string) => (
    <Text style={[type.heading, { marginTop: 12, marginBottom: 8 }]} accessibilityRole="header">
      {title}
    </Text>
  );
  // A drink in an alcohol-free row (or its "See all") opens, and shows, its alcohol-free version.
  const render_card = (entry: ExploreResult, card_width: number, in_row: boolean, row?: ShelfId | null) => {
    const alcohol_free = !!row && ALCOHOL_FREE_ROWS.includes(row) && entry.dish.kind === "cocktail";
    // Save keeps the version the card shows, not the regular drink.
    const shown = alcohol_free ? alcohol_free_entry(entry) : entry;
    return (
      <ExploreCard
        key={entry.dish.id}
        entry={entry}
        width={card_width}
        badge_limit={in_row ? ROW_CARD_BADGE_LIMIT : undefined}
        alcohol_free={alcohol_free}
        pantry_coverage={pantry_mode ? match_labels.get(entry.dish.id) : undefined}
        saved={!!bookmarks.find(shown)}
        busy={bookmarks.busy.has(entry.dish.id)}
        on_open={() => {
          remember(query);
          void open(entry.dish, { alcohol_free });
        }}
        on_bookmark={() => void bookmarks.toggle(shown)}
      />
    );
  };
  const collection_cards = (items: Collection[]) => (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(item) => item.id}
      initialNumToRender={3}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 12 }}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${item.entries.length} ${item.entries.length === 1 ? "recipe" : "recipes"}`}
          accessibilityHint="Opens this collection"
          onPress={() => choose_collection(item.id)}
          style={({ pressed }) => [
            { width: row_tile, backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden" },
            pressed_style(pressed),
          ]}
        >
          <RecipeCover
            id={item.id}
            title={item.title}
            kind={item.entries[0].dish.kind}
            source={item.entries[0].dish.source}
            width={row_tile}
            height={row_tile * 0.6}
          />
          <View style={{ padding: 12, gap: 4 }}>
            <Text style={[type.body, { minHeight: 44 * fontScale }]}>{item.title}</Text>
            <Text style={type.muted}>{`${item.entries.length} ${item.entries.length === 1 ? "recipe" : "recipes"}`}</Text>
          </View>
        </Pressable>
      )}
    />
  );
  const filter_group = (title: string, children: React.ReactNode) => (
    <View style={{ marginBottom: 12 }}>
      {heading(title)}
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{children}</View>
    </View>
  );
  const header = (
    <View style={{ gap: 8 }}>
      {!!bookmarks.error && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>
          {bookmarks.error}
        </Text>
      )}
      {!!filters.diet_aside && (
        <Text style={type.muted} accessibilityLiveRegion="polite">
          {`${filters.diet_aside[0].toUpperCase()}${filters.diet_aside.slice(1)} is off for drinks, because only meals are checked for it. It comes back when you choose Meals.`}
        </Text>
      )}
      {!!filters.collection &&
        heading(collections.find((collection) => collection.id === filters.collection)?.title ?? SHELVES[filters.collection].title)}
      {focused && !query.trim() && (
        <View>
          {heading("Recent")}
          {!!recent.length && (
            <Chip
              label="Clear recent searches"
              onPress={() =>
                void recent_store
                  .clear()
                  .then(set_recent)
                  .catch(() => {})
              }
            />
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {recent.map((term) => (
              <Chip key={term} label={explore_title(term).replace(/^./, (c) => c.toUpperCase())} onPress={() => run_search(term)} />
            ))}
          </View>
          {heading("Popular")}
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {popular.map((term) => (
              <Chip key={term} label={explore_title(term).replace(/^./, (c) => c.toUpperCase())} onPress={() => run_search(term)} />
            ))}
          </View>
        </View>
      )}
      {!!suggestions.length && (
        <View>
          {heading("Suggestions")}
          {suggestions.map((term) => (
            <Chip key={term} label={explore_title(term).replace(/^./, (c) => c.toUpperCase())} onPress={() => run_search(term)} />
          ))}
        </View>
      )}
      {/* What these recipes come from, which is also the way into the pantry. It's turned on and off in Filters. */}
      {pantry_mode && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pantry_items?.length ? `Your pantry, ${items_text(pantry_items.length)}` : "Your pantry"}
          accessibilityHint="Opens your pantry"
          onPress={() => open_kitchen("pantry", { slide: true })}
          style={({ pressed }) => [
            { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
            pressed_style(pressed),
          ]}
        >
          <Ionicons name="basket-outline" size={20} color={colors.muted} accessible={false} />
          <Text style={[type.body, { fontWeight: "600" }]}>From your pantry</Text>
          {!!pantry_items?.length && <Text style={type.muted}>{items_text(pantry_items.length)}</Text>}
          <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
        </Pressable>
      )}
      {pantry_mode && !!pantry_items?.length && (
        <Text style={type.muted}>
          {filters.sort === "recommended" ? "Best pantry matches first. " : ""}Check ingredient amounts before cooking.
        </Text>
      )}
      {!curated && (!pantry_mode || pantry_items !== null) && (
        <Text
          style={type.muted}
          accessibilityLiveRegion="polite"
        >{`${visible.length} ${visible.length === 1 ? "recipe" : "recipes"}`}</Text>
      )}
      {!!filters.diet && (
        <Text style={type.muted}>
          Matches the ingredients in the version that opens. Check packaged labels and allergens before cooking.
        </Text>
      )}
      {filters.alcohol === "adaptable" && <Text style={type.muted}>Open a drink and choose its alcohol-free version.</Text>}
    </View>
  );
  // Pinned while scrolling: All / Meals / Drinks as full-width tabs, then search with the filter icon at its end.
  const pinned = (
    <View testID="explore-pinned" style={{ backgroundColor: colors.background, paddingTop: 12, paddingBottom: 8, gap: 12 }}>
      <SegmentedTabs
        accessibility_label="Recipe type"
        selected_key={filters.kind}
        items={[
          { key: "all", label: "All", accessibility_label: "All" },
          { key: "meal", label: "Meals", accessibility_label: "Meals" },
          { key: "cocktail", label: "Drinks", accessibility_label: "Drinks" },
        ]}
        onSelect={(key) => {
          if (key === filters.kind && key !== "all") return;
          if (key === "all") {
            if (pantry_mode) {
              set_filters(DEFAULT_EXPLORE_FILTERS);
              set_query("");
              forget_route();
            } else reset(true);
            return;
          }
          set_filters(filters_for_kind(filters, key as "meal" | "cocktail"));
          set_grid(true);
          forget_route();
        }}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          paddingLeft: 16,
          paddingRight: 4,
        }}
      >
        <Ionicons name="search" size={20} color={colors.muted} accessible={false} />
        <TextInput
          ref={search_box}
          accessibilityLabel="Search meals, drinks and ingredients"
          placeholder="Search by recipe or ingredient"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={set_query}
          onFocus={() => set_focused(true)}
          onBlur={() => set_focused(false)}
          // The text in the box, not `query`: on a slow phone the last letters may not have reached the screen's state yet.
          onSubmitEditing={({ nativeEvent }) => run_search(nativeEvent.text)}
          maxLength={120}
          returnKeyType="search"
          autoCorrect={false}
          style={{ flex: 1, minHeight: 48, fontSize: 16, color: colors.text }}
        />
        {!!query && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => set_query("")}
            style={{ minWidth: 44, minHeight: 48, justifyContent: "center", alignItems: "center" }}
          >
            <Ionicons name="close" size={20} color={colors.text} accessible={false} />
          </Pressable>
        )}
        {/* The filter icon at the search bar's right end, with a count badge when filters are on. */}
        <Pressable
          ref={filter_button}
          testID="explore-filters"
          accessibilityRole="button"
          accessibilityLabel={count ? `Filters, ${count} on` : "Filters"}
          accessibilityHint="Opens filters and sort options"
          accessibilityState={{ expanded: sheet }}
          onPress={() => set_sheet(true)}
          style={{
            minHeight: 48,
            minWidth: 48,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Ionicons name="options-outline" size={22} color={colors.text} accessible={false} />
          {!!count && (
            <View
              testID="explore-filter-count"
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={{
                position: "absolute",
                top: 0,
                right: -2,
                minWidth: 22,
                height: 22,
                borderRadius: 11,
                paddingHorizontal: 4,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.accent,
                borderWidth: 2,
                borderColor: colors.surface,
              }}
            >
              <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: "700" }}>{count}</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
  const rows: Block[] = [
    { id: "pinned", pinned: true },
    { id: "intro", intro: true },
    ...(blocks.length ? blocks : [{ id: "empty", empty: true as const }]),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingHorizontal: 20, paddingTop: insets.top + 16 }}>
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <Text style={type.display} accessibilityRole="header">
            Explore
          </Text>
        }
        // The header (the title) is index 0, so the tabs and search are index 1.
        stickyHeaderIndices={[1]}
        contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
        initialNumToRender={4}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) =>
          item.pinned ? (
            pinned
          ) : item.intro ? (
            header
          ) : item.empty ? (
            <View style={{ paddingVertical: 20, gap: 8 }}>
              {heading(
                pantry_mode
                  ? pantry_failed
                    ? "Couldn’t load Pantry"
                    : pantry_items === null
                      ? "Loading Pantry…"
                      : pantry_items.length === 0
                        ? "Your pantry is empty"
                        : "No pantry matches"
                  : "No recipes match",
              )}
              {pantry_mode ? (
                pantry_items !== null && (
                  <Text style={type.body}>
                    {pantry_items.length
                      ? "Try a different search or add more ingredients in Kitchen → Pantry."
                      : "Add ingredients in Kitchen → Pantry to find recipes that use them."}
                  </Text>
                )
              ) : (
                <Text style={type.body}>{query.trim() ? `No recipes found for “${query.trim()}”.` : "Try changing your filters."}</Text>
              )}
              {!!spellings.length && (
                <View>
                  {heading("Did you mean")}
                  {spellings.map((term) => (
                    <Chip key={term} label={explore_title(term).replace(/^./, (c) => c.toUpperCase())} onPress={() => run_search(term)} />
                  ))}
                </View>
              )}
              {(!!count || filters.kind !== "all") && <Chip label="Clear filters" onPress={() => reset()} />}
              {(pantry_mode || !!count || filters.kind !== "all") && (
                <Chip
                  label="Search all recipes"
                  onPress={() => {
                    set_pantry_mode(false);
                    reset();
                  }}
                />
              )}
              {filters.alcohol === "alcohol-free" && (
                <Chip label="Show drinks with alcohol-free versions" onPress={() => patch({ alcohol: "adaptable" })} />
              )}
              {heading("Browse collections")}
              {collection_cards(collections.slice(0, 3))}
            </View>
          ) : item.section ? (
            // The first heading sits right under search; later ones get room above them.
            <Text style={[type.display, { marginTop: index === 2 ? 0 : 20 }]} accessibilityRole="header">
              {item.section}
            </Text>
          ) : item.collections ? (
            <View>
              {heading("Collections")}
              {collection_cards(item.collections)}
            </View>
          ) : item.collection ? (
            <View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}>{heading(item.collection.title)}</View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`See all ${item.collection.title}`}
                  onPress={() => choose_collection(item.collection!.id)}
                  style={({ pressed }) => [
                    { minHeight: 44, minWidth: 60, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2 },
                    pressed_style(pressed),
                  ]}
                >
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: "600" }}>See all</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted} accessible={false} />
                </Pressable>
              </View>
              <FlatList
                horizontal
                data={item.collection.entries.slice(0, 12)}
                keyExtractor={(entry) => entry.dish.id}
                initialNumToRender={3}
                windowSize={3}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, alignItems: "stretch" }}
                renderItem={({ item: entry }) => render_card(entry, row_tile, true, item.collection!.id)}
              />
            </View>
          ) : item.title ? (
            heading(item.title)
          ) : (
            <View
              testID="explore-grid-row"
              accessibilityLabel={`${columns} column recipe grid`}
              style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}
            >
              {item.entries?.map((entry) => render_card(entry, tile, false, filters.collection))}
            </View>
          )
        }
      />
      {sheet && (
        <KitchenSheet
          title="Filters"
          on_close={close_filters}
          // Pinned under the list, so it stays in view while the filters scroll.
          footer={
            <View testID="filters-footer" style={{ gap: 8 }}>
              <Text style={type.muted} accessibilityLiveRegion="polite">
                {active_filters_text(count)}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear all"
                  accessibilityHint="Turns every filter off"
                  onPress={() => reset(true)}
                  style={({ pressed }) => [
                    {
                      minHeight: 48,
                      paddingHorizontal: 16,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: colors.border,
                      justifyContent: "center",
                    },
                    pressed_style(pressed),
                  ]}
                >
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600" }}>Clear all</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${visible.length} ${visible.length === 1 ? "recipe" : "recipes"}`}
                  onPress={() => {
                    close_filters();
                    set_grid(true);
                  }}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      minHeight: 48,
                      backgroundColor: colors.accent,
                      padding: 12,
                      borderRadius: 14,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                    pressed_style(pressed),
                  ]}
                >
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ color: colors.accentText, fontSize: 16, fontWeight: "700", textAlign: "center" }}
                  >{`Show ${visible.length} ${visible.length === 1 ? "recipe" : "recipes"}`}</Text>
                </Pressable>
              </View>
            </View>
          }
        >
          {/* Sort first: it's the one people change most. */}
          {filter_group(
            "Sort",
            (
              [
                ["recommended", pantry_mode ? "Best pantry matches" : "Recommended"],
                ["quickest", "Quickest"],
                ["name", "A–Z"],
              ] as const
            ).map(([value, label]) => (
              <Chip key={value} label={label} selected={filters.sort === value} onPress={() => patch({ sort: value })} />
            )),
          )}
          <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={[type.body, { flex: 1 }]}>Use my pantry</Text>
            <Switch
              accessibilityLabel="Use my pantry"
              accessibilityRole="switch"
              value={pantry_mode}
              onValueChange={(value) => {
                set_pantry_mode(value);
                forget_route();
              }}
              style={{ minHeight: 44, minWidth: 44 }}
            />
          </View>
          {filter_group(
            "Total time",
            ([null, 15, 30, 60] as const).map((minutes) => (
              <Chip
                key={minutes ?? "any"}
                label={minutes === null ? "Any time" : minutes === 60 ? "1 hour or less" : `${minutes} min or less`}
                selected={(filters.max_minutes ?? (filters.quick ? 30 : null)) === minutes}
                // "Any time" is the default: it never shows the ×.
                removable={minutes !== null}
                onPress={() => patch({ max_minutes: minutes, quick: false })}
              />
            )),
          )}
          {filters.kind !== "cocktail" &&
            filter_group(
              "Diet",
              DIETS.filter((diet) => entries.some((entry) => entry.dish.kind === "meal" && entry.fits?.includes(diet))).map((diet) => (
                <Chip
                  key={diet}
                  label={`${diet[0].toUpperCase()}${diet.slice(1)}`}
                  selected={filters.diet === diet}
                  removable
                  onPress={() => patch({ diet: filters.diet === diet ? null : diet })}
                />
              )),
            )}
          {filters.kind !== "cocktail" && (
            // In a wrapping row like the other chips, so a single chip keeps its own width.
            <View testID="filters-veggie" style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 12 }}>
              <Chip label={VEGGIE_PACKED} selected={filters.plant} removable onPress={() => patch({ plant: !filters.plant })} />
            </View>
          )}
          {filters.kind !== "meal" &&
            filter_group(
              "Spirit",
              SPIRITS.map((spirit) => (
                <Chip
                  key={spirit}
                  label={spirit}
                  selected={filters.spirit === spirit}
                  removable
                  onPress={() => patch({ spirit: filters.spirit === spirit ? null : spirit })}
                />
              )),
            )}
          {filters.kind !== "meal" &&
            filter_group(
              "Alcohol",
              ALCOHOL.map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  selected={filters.alcohol === value}
                  removable
                  onPress={() => patch({ alcohol: filters.alcohol === value ? null : value })}
                />
              )),
            )}
        </KitchenSheet>
      )}
    </View>
  );
}
