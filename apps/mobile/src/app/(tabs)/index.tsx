import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../../AppContext";
import { photos_left_text, useCamera } from "../../camera/CameraProvider";
import type { CollectionDish } from "../../recipes/collectionPhotos";
import { vegetable_forward_dishes } from "../../recipes/cardLabel";
import { dish_minutes, home_shelves, local_day, type Pairing, tonights_pick } from "../../recipes/shelves";
import { type SavedRecipe } from "../../recipes/types";
import { first_working, generated_as_current, saved_photo_of, type ViewedItem, viewed_items } from "../../recipes/recentItems";
import { useCardLabel, useOpenWallDish, useOpeningDiet } from "../../recipes/useOpenWallDish";
import { useOnboarding } from "../../onboarding/OnboardingProvider";
import { usePremium } from "../../paywall/usePremium";
import { type KitchenSection, open_kitchen } from "../../planner/kitchen";
import { greeting } from "../../ui/greeting";
import { CardLabel } from "../../ui/CardLabel";
import { PhotoCard } from "../../ui/PhotoCard";
import { SavedCard } from "../../saved/SavedCard";
import { useTheme, useThemedStyles, type Palette } from "../../ui/theme";
import { PhotoWall } from "../../ui/PhotoWall";
import { useLocalClock } from "../../ui/useLocalClock";

/**
 * A recently viewed recipe's small photo: the bundled one, or for a recipe made with AI its copy in Saved (the same
 * cover Saved shows), then its library photo.
 */
function RecentPhoto({ item, saved_photo, style }: { item: ViewedItem; saved_photo: string | null; style: object }) {
  const { api } = useApp();
  // Every address that failed, so a missing saved copy and an offline library photo both end at the artwork.
  const [failed, set_failed] = useState<string[]>([]);
  const library = item.entry?.image_url ? api.image_uri(item.entry.image_url) : null;
  const uri = first_working([saved_photo, library], failed);
  if (item.dish) return <Image source={item.dish.source} style={style} accessible={false} />;
  if (uri) return <Image source={{ uri }} style={style} accessible={false} onError={() => set_failed((f) => [...f, uri])} />;
  return <Image source={HERO_ART} style={[style, { opacity: 0.85 }]} resizeMode="contain" accessible={false} />;
}

const HERO_ART = require("../../../assets/hero.png");

// Tells Explore a "See all" was tapped again: the same row twice still opens it afresh (see explore.tsx).
let see_all_taps = 0;
const fresh_open = () => `${Date.now()}-${(see_all_taps += 1)}`;

export default function HomeScreen() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { saved, set_current, recent: recently_viewed } = useApp();
  const open = useOpenWallDish();
  // Home can stay open overnight, so the greeting and the day's picks follow the clock, not the first render.
  const clock = useLocalClock();
  const clock_refresh = clock.refresh;
  const day = local_day(clock.now);
  const pick = useMemo(() => tonights_pick(day), [day]);
  // More of what the person chose in the first-launch tour: cocktails, meals, or an even mix.
  const mix = useOnboarding().values.interest;
  // Each card's label is for the recipe it opens (a Premium vegetarian or vegan opens that version).
  const card_label = useCardLabel();
  const meal_diet = useOpeningDiet()("meal");
  const shelves = useMemo(() => home_shelves(day, 10, mix, vegetable_forward_dishes(meal_diet)), [day, mix, meal_diet]);
  const [viewed, set_viewed] = useState<ViewedItem[]>([]);
  const { photosLeft, refresh_allowance } = useCamera();
  const insets = useSafeAreaInsets();
  const [all_saved, set_all_saved] = useState<SavedRecipe[]>([]);
  const recent = all_saved.slice(0, 8);

  useFocusEffect(
    useCallback(() => {
      clock_refresh();
      refresh_allowance();
      recently_viewed?.list().then(
        (entries) => set_viewed(viewed_items(entries).slice(0, 8)),
        () => set_viewed([]),
      );
      saved.list().then(set_all_saved, () => set_all_saved([]));
    }, [saved, refresh_allowance, recently_viewed, clock_refresh]),
  );

  const allowance = photos_left_text(photosLeft);
  const hour = clock.now.getHours();
  const evening = hour >= 17;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 32 }}>
      <View style={styles.pad}>
        <Text style={type.muted}>{greeting(hour)}</Text>
        <Text style={[type.display, { marginTop: 4 }]} accessibilityRole="header">
          {evening ? "What are you having tonight?" : "What are you having?"}
        </Text>
        {allowance && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{allowance}</Text>
          </View>
        )}
        {/* Search the whole collection, right at the top: it opens Explore with the search box ready. */}
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search by recipe or ingredient"
          accessibilityHint="Opens Explore with the search box ready"
          onPress={() => router.navigate({ pathname: "/explore", params: { search: String(Date.now()) } })}
          style={({ pressed }) => [styles.searchBar, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="search" size={20} color={colors.muted} accessible={false} />
          <Text style={[type.muted, { fontSize: 16 }]}>Search by recipe or ingredient</Text>
        </Pressable>
        <KitchenShortcuts />
      </View>

      <PhotoWall />

      <TonightsPick pairing={pick} on_open={open} meal_label={card_label(pick.meal)} />

      {shelves.map((shelf) => (
        <View key={shelf.id}>
          <SectionHeader
            title={shelf.title}
            note={shelf.note}
            see_all={`See all ${shelf.title.toLowerCase()}`}
            // A fresh "open" each time, so Explore shows the row afresh even if it last showed the same one.
            on_see_all={() => router.navigate({ pathname: "/explore", params: { shelf: shelf.id, open: fresh_open() } })}
          />
          <FlatList
            horizontal
            data={shelf.dishes}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item }) => (
              <PhotoCard
                title={item.name}
                kind={item.kind}
                minutes={dish_minutes(item)}
                photoUri={null}
                photoSource={item.source}
                width={150}
                height={180}
                onPress={() => void open(item)}
                label={card_label(item)}
              />
            )}
          />
        </View>
      ))}

      {viewed.length > 0 && (
        <>
          <SectionHeader title="Recently viewed" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}>
            {viewed.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.name} recipe, ${item.kind === "meal" ? "meal" : "drink"}`}
                onPress={() => {
                  if (item.dish) return void open(item.dish);
                  if (!item.entry) return;
                  // A recipe made with AI reopens as it was kept: no AI request and no allowance used.
                  set_current(generated_as_current(item.entry));
                  router.push("/recipe");
                }}
                style={({ pressed }) => [styles.recentChip, pressed && { opacity: 0.7 }]}
              >
                <RecentPhoto item={item} saved_photo={saved_photo_of(item, all_saved)} style={styles.recentPhoto} />
                <Text style={[type.body, { maxWidth: 140 }]} numberOfLines={1}>
                  {item.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}

      {recent.length > 0 && (
        <>
          <View style={[styles.pad, styles.sectionHeader]}>
            <Text style={[type.heading, { marginTop: 0, marginBottom: 0 }]} accessibilityRole="header">
              Recently saved
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="See all saved recipes"
              hitSlop={10}
              onPress={() => open_kitchen("saved")}
            >
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          <FlatList
            horizontal
            data={recent}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item }) => <SavedCard item={item} width={160} height={200} />}
          />
        </>
      )}
    </ScrollView>
  );
}

/** A section title with an optional "See all" link. */
function SectionHeader({
  title,
  note,
  see_all,
  on_see_all,
}: {
  title: string;
  /** A short line under the title, when the title needs explaining. */
  note?: string;
  see_all?: string;
  on_see_all?: () => void;
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={[styles.pad, styles.sectionHeader]}>
      <View style={{ flexShrink: 1 }}>
        <Text style={[type.heading, { marginTop: 0, marginBottom: 0 }]} accessibilityRole="header">
          {title}
        </Text>
        {!!note && <Text style={[type.muted, { marginTop: 2 }]}>{note}</Text>}
      </View>
      {on_see_all && (
        <Pressable accessibilityRole="link" accessibilityLabel={see_all} hitSlop={10} onPress={on_see_all}>
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * A slim row of shortcuts to the Kitchen tab's Plan, List and Pantry (Premium: a lock shows for a free account). Every
 * button is the same width, in one row that scrolls sideways, so none wraps onto its own line.
 */
function KitchenShortcuts() {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { premium } = usePremium();
  const items: { section: KitchenSection; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { section: "plan", label: "Meal plan", icon: "calendar-outline" },
    { section: "list", label: "Shopping list", icon: "cart-outline" },
    { section: "pantry", label: "Pantry", icon: "nutrition-outline" },
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shortcuts} contentContainerStyle={styles.shortcutsRow}>
      {items.map((item) => (
        <Pressable
          key={item.section}
          accessibilityRole="button"
          accessibilityLabel={premium === false ? `${item.label}, part of Premium` : `Open your ${item.label.toLowerCase()}`}
          onPress={() => open_kitchen(item.section)}
          style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name={item.icon} size={18} color={colors.accentInk} accessible={false} />
          <Text style={styles.shortcutText}>{item.label}</Text>
          {premium === false && <Ionicons name="lock-closed" size={11} color={colors.muted} accessible={false} />}
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * Tonight's pick: a meal and a drink that go together, changing every day. Each half opens its own recipe. The meal's
 * label ("Plant-packed") sits right under its photo and is part of what screen readers say for that photo.
 */
function TonightsPick({
  pairing,
  on_open,
  meal_label,
}: {
  pairing: Pairing;
  on_open: (dish: CollectionDish) => void;
  meal_label: string | null;
}) {
  const { type } = useTheme();
  // Exact sizes: Android otherwise sizes bundled photos from the picture itself, and they spill over the text.
  const half = Math.floor((useWindowDimensions().width - 20 * 2 - 2) / 2);
  const styles = useThemedStyles(create_styles);
  const { meal, drink, line } = pairing;
  return (
    <>
      <SectionHeader title="Tonight's pick" />
      <View style={styles.pad}>
        <View style={styles.pickCard}>
          <View style={styles.pickPhotos}>
            {[meal, drink].map((dish) => (
              <Pressable
                key={dish.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${dish.name} recipe, ${dish.kind === "meal" ? "meal" : "drink"}${
                  dish.kind === "meal" && meal_label ? `, ${meal_label.toLowerCase()}` : ""
                }`}
                onPress={() => on_open(dish)}
                style={({ pressed }) => [{ width: half, height: PICK_HEIGHT, overflow: "hidden" }, pressed && { opacity: 0.8 }]}
              >
                <Image source={dish.source} style={{ width: half, height: PICK_HEIGHT }} resizeMode="cover" accessible={false} />
              </Pressable>
            ))}
          </View>
          {!!meal_label && (
            <View style={{ width: half, paddingHorizontal: 14, paddingTop: 10 }}>
              <CardLabel label={meal_label} />
            </View>
          )}
          <View style={{ padding: 14, gap: 2 }}>
            <Text style={type.title}>
              {meal.name} + {drink.name}
            </Text>
            <Text style={type.muted}>{line}. Tap either photo for its recipe.</Text>
          </View>
        </View>
      </View>
    </>
  );
}

const PICK_HEIGHT = 190;
// Wide enough for "Shopping list" with its icon and lock at the app's largest text size before it wraps.
const SHORTCUT_WIDTH = 156;

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    // The row reaches the screen edges so it can scroll; its padding keeps the first button lined up with the search bar.
    shortcuts: { marginTop: 12, marginHorizontal: -20 },
    shortcutsRow: { paddingHorizontal: 20, gap: 8 },
    shortcut: {
      width: SHORTCUT_WIDTH,
      paddingHorizontal: 10,
      minHeight: 44,
      borderRadius: 20,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
    shortcutText: { color: colors.text, fontSize: 15, fontWeight: "600" },
    badge: {
      alignSelf: "flex-start",
      marginTop: 10,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    badgeText: { color: colors.accentInk, fontSize: 13, fontWeight: "600" },
    sectionHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 28, marginBottom: 12 },
    searchBar: {
      marginTop: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    pickCard: { backgroundColor: colors.surface, borderRadius: 18, overflow: "hidden" },
    pickPhotos: { flexDirection: "row", height: PICK_HEIGHT, gap: 2 },
    recentChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 6,
      paddingRight: 14,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    recentPhoto: { width: 44, height: 44, borderRadius: 10 },
    seeAll: { color: colors.accentInk, fontSize: 14, fontWeight: "600" },
  });
