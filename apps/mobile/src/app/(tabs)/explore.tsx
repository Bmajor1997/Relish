// Explore keeps search and kind tabs visible; refinement controls scroll with the catalog on small screens.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { is_shelf_id, SHELVES, type ShelfId } from "../../recipes/shelves";
import {
  DEFAULT_EXPLORE_FILTERS,
  explore_entries,
  explore_results,
  filters_for_collection,
  filters_for_kind,
  SPIRITS,
  type ExploreFilters,
  type ExploreResult,
} from "../../recipes/exploreCatalog";
import { compact_recipe_title } from "../../recipes/compactRecipeTitle";
import { format_minutes } from "../../recipes/format";
import { useOpenWallDish, useOpeningDiet } from "../../recipes/useOpenWallDish";
import { CardLabel } from "../../ui/CardLabel";
import { Button, Chip, useTheme } from "../../ui/theme";

const COLLECTIONS: ShelfId[] = ["quick", "brunch", "vegetable-forward", "classics"];
const ALCOHOL = [
  ["alcoholic", "Alcoholic"],
  ["alcohol-free", "Alcohol-free"],
  ["adaptable", "Has an alcohol-free version"],
] as const;
const time_text = (minutes: number | null) =>
  minutes === null ? "Time unavailable" : minutes === 0 ? "Under 1 min" : `Total ${format_minutes(minutes)}`;

export default function ExploreScreen() {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 360 || fontScale > 1.3 ? 1 : 2;
  const tile = Math.floor((width - 40 - (columns === 2 ? 12 : 0)) / columns);
  const open = useOpenWallDish();
  const meal_diet = useOpeningDiet()("meal");
  const entries = useMemo(() => explore_entries(meal_diet), [meal_diet]);
  const params = useLocalSearchParams<{ shelf?: string; search?: string; open?: string }>();
  const [query, set_query] = useState("");
  const [filters, set_filters] = useState<ExploreFilters>(DEFAULT_EXPLORE_FILTERS);
  const [sort_open, set_sort_open] = useState(false);
  const [opened_with, set_opened_with] = useState<string | undefined>(undefined);
  const search_box = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<ExploreResult>>(null);
  // Home's "See all" and search bar send a fresh "open" or "search" value every tap, so each tap starts afresh; coming
  // back to Explore by the tab bar keeps the same link, and the person's filters and search stay as they left them.
  const asked = `${params.shelf ?? ""}|${params.search ?? ""}|${params.open ?? ""}`;
  if (asked !== opened_with) {
    set_opened_with(asked);
    if (is_shelf_id(params.shelf)) {
      set_filters(filters_for_collection(filters, params.shelf));
      set_query("");
    } else if (params.search || params.open) {
      set_filters({ ...DEFAULT_EXPLORE_FILTERS, sort: filters.sort });
      set_query("");
    }
  }
  useEffect(() => {
    if (params.search) search_box.current?.focus();
  }, [params.search]);
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filters, query, meal_diet]);

  const visible = useMemo(() => explore_results(entries, filters, query), [entries, filters, query]);
  const patch = (next: Partial<ExploreFilters>) => set_filters((old) => ({ ...old, ...next }));
  const forget_route_filter = () => router.setParams({ shelf: undefined, search: undefined, open: undefined });
  // Opens "Create a recipe", with the search and the Meals or Cocktails filter carried over as a starting point.
  const open_create = (describe = "") =>
    router.push({
      pathname: "/create",
      params: { ...(describe ? { describe } : {}), ...(filters.kind === "cocktail" ? { kind: "cocktail" } : {}) },
    });
  const choose_kind = (kind: ExploreFilters["kind"]) => {
    if (kind === filters.kind && kind !== "all") return;
    set_filters(filters_for_kind(filters, kind));
    forget_route_filter();
  };
  const clear_filters = (all_recipes = false) => {
    set_filters({ ...DEFAULT_EXPLORE_FILTERS, kind: all_recipes ? "all" : filters.kind, sort: filters.sort });
    forget_route_filter();
  };
  const active_names = [
    filters.kind === "meal" ? "Meals" : filters.kind === "cocktail" ? "Cocktails" : null,
    filters.collection ? SHELVES[filters.collection].title : null,
    filters.quick ? "30 min or less" : null,
    filters.plant ? "Plant-packed" : null,
    filters.diet,
    filters.spirit,
    ALCOHOL.find(([value]) => value === filters.alcohol)?.[1],
  ].filter(Boolean);
  const refined = !!(filters.collection || filters.quick || filters.plant || filters.diet || filters.spirit || filters.alcohol);
  const count_noun = filters.kind === "meal" ? "meal" : filters.kind === "cocktail" ? "cocktail" : "recipe";
  const results_text = `${visible.length} ${count_noun}${visible.length === 1 ? "" : "s"}`;
  const sort_label = filters.sort === "name" ? "A–Z" : "Quickest";

  const header = (
    <View style={{ gap: 4 }}>
      {filters.kind === "meal" && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel="Meal filters">
          <Chip label="30 min or less" removable selected={filters.quick} onPress={() => patch({ quick: !filters.quick })} />
          <Chip label="Plant-packed" removable selected={filters.plant} onPress={() => patch({ plant: !filters.plant })} />
          {(["vegetarian", "vegan"] as const).map((diet) => (
            <Chip
              key={diet}
              label={`${diet[0].toUpperCase()}${diet.slice(1)}`}
              removable
              selected={filters.diet === diet}
              onPress={() => patch({ diet: filters.diet === diet ? null : diet })}
            />
          ))}
        </ScrollView>
      )}
      {filters.kind === "cocktail" && (
        <>
          <Text style={type.label}>SPIRITS</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="Spirit filters"
          >
            {SPIRITS.map((spirit) => (
              <Chip
                key={spirit}
                label={spirit}
                removable
                selected={filters.spirit === spirit}
                onPress={() => patch({ spirit: filters.spirit === spirit ? null : spirit })}
              />
            ))}
          </ScrollView>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="Alcohol filters"
          >
            {ALCOHOL.map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                removable
                selected={filters.alcohol === value}
                onPress={() => patch({ alcohol: filters.alcohol === value ? null : value })}
              />
            ))}
          </ScrollView>
          {filters.alcohol === "adaptable" && <Text style={type.muted}>Open a cocktail and choose its alcohol-free version.</Text>}
        </>
      )}
      <Text style={type.label}>COLLECTIONS</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel="Recipe collections"
      >
        {COLLECTIONS.map((id) => (
          <Chip
            key={id}
            label={SHELVES[id].title}
            removable
            selected={filters.collection === id}
            onPress={() => {
              set_filters(filters.collection === id ? { ...filters, collection: null } : filters_for_collection(filters, id));
              forget_route_filter();
            }}
          />
        ))}
      </ScrollView>
      {!!filters.collection && !COLLECTIONS.includes(filters.collection) && (
        <Chip
          label={SHELVES[filters.collection].title}
          removable
          selected
          onPress={() => {
            patch({ collection: null });
            forget_route_filter();
          }}
        />
      )}
      {!!active_names.length && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[type.muted, { flex: 1 }]}>{`Showing: ${active_names.join(" · ")}`}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search and all filters"
            style={{ minHeight: 48, justifyContent: "center" }}
            onPress={() => {
              set_query("");
              clear_filters(true);
            }}
          >
            <Text style={{ color: colors.accentInk, fontWeight: "600" }}>Clear all</Text>
          </Pressable>
        </View>
      )}
      {!!filters.collection && !!SHELVES[filters.collection].note && <Text style={type.muted}>{SHELVES[filters.collection].note}</Text>}
      {!!filters.diet && (
        <Text style={type.muted}>
          Matches the ingredients in the version that opens. Check packaged labels and allergens before cooking.
        </Text>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text style={[type.body, { flex: 1 }]} accessibilityLiveRegion="polite">
          {results_text}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort recipes: ${sort_label}`}
          accessibilityState={{ expanded: sort_open }}
          onPress={() => set_sort_open(!sort_open)}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={{ color: colors.accentInk, fontWeight: "600" }}>{`Sort: ${sort_label}`}</Text>
        </Pressable>
      </View>
      {sort_open && (
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          <Chip
            label="A–Z"
            selected={filters.sort === "name"}
            onPress={() => {
              patch({ sort: "name" });
              set_sort_open(false);
            }}
          />
          <Chip
            label="Quickest"
            selected={filters.sort === "quickest"}
            onPress={() => {
              patch({ sort: "quickest" });
              set_sort_open(false);
            }}
          />
        </View>
      )}
      {!!query.trim() && (
        <Text style={[type.muted, { marginBottom: 8 }]}>
          Name matches first, then ingredients. Sorting applies within each match group.
        </Text>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingHorizontal: 20, paddingTop: insets.top + 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text style={[type.display, { flexShrink: 1 }]} accessibilityRole="header">
          Explore
        </Text>
        {/* "Create a recipe": a meal or cocktail written with AI from the person's description (src/app/create.tsx). */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create a recipe"
          accessibilityHint="Describe a meal or cocktail and Relish writes it with AI"
          onPress={() => open_create()}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: 22,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name="add" size={18} color={colors.accentInk} accessible={false} />
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: "600" }}>Create</Text>
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          paddingHorizontal: 14,
          marginTop: 12,
        }}
      >
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput
          ref={search_box}
          accessibilityLabel="Search meals, cocktails and ingredients"
          placeholder="Search by recipe or ingredient"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={set_query}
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
            <Ionicons name="close" size={20} color={colors.text} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>
        {(
          [
            ["all", "All"],
            ["meal", "Meals"],
            ["cocktail", "Cocktails"],
          ] as const
        ).map(([value, label]) => (
          <Chip key={value} label={label} selected={filters.kind === value} onPress={() => choose_kind(value)} />
        ))}
      </View>
      <FlatList
        ref={list}
        key={columns}
        data={visible}
        keyExtractor={(item) => item.dish.id}
        numColumns={columns}
        columnWrapperStyle={columns === 2 ? { gap: 12 } : undefined}
        ListHeaderComponent={header}
        contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
        initialNumToRender={8}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={{ paddingVertical: 20, gap: 8 }}>
            <Text style={type.body} accessibilityRole="header">
              No recipes match
            </Text>
            {filters.alcohol === "alcohol-free" && (
              <>
                <Text style={type.muted}>Some cocktails also have an alcohol-free version.</Text>
                <Chip label="Show cocktails with alcohol-free versions" onPress={() => patch({ alcohol: "adaptable" })} />
              </>
            )}
            <Text
              style={type.muted}
            >{`${query.trim() ? `Search: “${query.trim()}”. ` : ""}${active_names.length ? `Active filters: ${active_names.join(" · ")}.` : "Try a recipe name or an ingredient."}`}</Text>
            {refined && <Chip label="Clear filters" onPress={() => clear_filters()} />}
            {(refined || filters.kind !== "all") && <Chip label="Search all recipes" onPress={() => clear_filters(true)} />}
            {!!query && <Chip label="Clear search" onPress={() => set_query("")} />}
            <Text style={[type.body, { marginTop: 8 }]}>Not here? Describe it and Relish can create it for you.</Text>
            <Button label="Create a recipe" variant="secondary" onPress={() => open_create(query.trim())} />
          </View>
        }
        renderItem={({ item }) => {
          const { dish, label, minutes, version, ingredient_match } = item;
          const display = compact_recipe_title(dish.name);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${dish.name} recipe, ${dish.kind === "meal" ? "meal" : "cocktail"}, ${time_text(minutes)}${label ? `, ${label.toLowerCase()}` : ""}${version ? `, ${version} version` : ""}${ingredient_match ? ", matched by ingredient" : ""}`}
              onPress={() => void open(dish)}
              style={({ pressed }) => [
                { width: tile, backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden" },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Image source={dish.source} style={{ width: tile, height: tile }} resizeMode="cover" accessible={false} />
              <View style={{ padding: 12, gap: 4 }}>
                <Text style={type.body}>{display.name}</Text>
                {display.detail && <Text style={type.muted}>{display.detail}</Text>}
                <Text
                  style={type.muted}
                >{`${filters.kind === "all" ? `${dish.kind === "meal" ? "Meal" : "Cocktail"} · ` : ""}${time_text(minutes)}`}</Text>
                {!!version && <Text style={type.muted}>{`${version[0].toUpperCase()}${version.slice(1)} version`}</Text>}
                {ingredient_match && <Text style={type.muted}>Ingredient match</Text>}
                {!!label && (
                  <View style={{ marginTop: 2 }}>
                    <CardLabel label={label} />
                  </View>
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
