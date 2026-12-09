import { useRecipeOpenGuard } from "../../recipes/useRecipeOpenGuard";
import { RecipeCover } from "../../ui/RecipeCover";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../../AppContext";
import { photos_left_text, useCamera } from "../../camera/CameraProvider";
import { vegetable_forward_dishes } from "../../recipes/cardLabel";
import { dish_minutes, home_shelves, is_dry_january, local_day } from "../../recipes/shelves";
import { tonights_pick_for } from "../../health/tonight";
import { useHealthSettings } from "../../health/useHealth";
import { type SavedRecipe } from "../../recipes/types";
import { first_working, generated_as_current, saved_photo_of, type ViewedItem, viewed_items } from "../../recipes/recentItems";
import { useCardLabel, useOpenWallDish, useOpeningDiet } from "../../recipes/useOpenWallDish";
import { useOnboarding } from "../../onboarding/OnboardingProvider";
import { open_kitchen } from "../../planner/kitchen";
import { first_name, home_question } from "../../home/homeCopy";
import { HomeShortcuts } from "../../home/HomeShortcuts";
import { TonightCard } from "../../home/TonightCard";
import { greeting } from "../../ui/greeting";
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
  return <RecipeCover id={item.name} title={item.name} kind={item.kind} height={60} width={60} />;
}

// Tells Explore a "See all" was tapped again: the same row twice still opens it afresh (see explore.tsx).
let see_all_taps = 0;
const fresh_open = () => `${Date.now()}-${(see_all_taps += 1)}`;

export default function HomeScreen() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { user, saved, set_current, recent: recently_viewed } = useApp();
  const open = useOpenWallDish();
  const { claim } = useRecipeOpenGuard(useApp().recipe_requests);
  // Home can stay open overnight, so the greeting and the day's picks follow the clock, not the first render.
  const clock = useLocalClock();
  const clock_refresh = clock.refresh;
  const day = local_day(clock.now);
  // The day's pairing, or a nearby one that matches more of the person's health goals (none: the day's own).
  const { goals } = useHealthSettings();
  const pick = useMemo(() => tonights_pick_for(day, goals), [day, goals]);
  // More of what the person chose in the first-launch tour: cocktails, meals, or an even mix.
  const mix = useOnboarding().values.interest;
  // Each card's label is for the recipe it opens (a Premium vegetarian or vegan opens that version).
  const card_label = useCardLabel();
  const meal_diet = useOpeningDiet()("meal");
  // In January, a "Dry January" row comes first.
  const january = is_dry_january(clock.now);
  const shelves = useMemo(() => home_shelves(day, 10, mix, vegetable_forward_dishes(meal_diet), january), [day, mix, meal_diet, january]);
  const [viewed_snapshot, set_viewed_snapshot] = useState<{ store: typeof recently_viewed; items: ViewedItem[] } | null>(null);
  const viewed = viewed_snapshot && viewed_snapshot.store === recently_viewed ? viewed_snapshot.items : [];
  const { photosLeft, refresh_allowance } = useCamera();
  const insets = useSafeAreaInsets();
  const [saved_snapshot, set_saved_snapshot] = useState<{ store: typeof saved; items: SavedRecipe[] } | null>(null);
  const all_saved = saved_snapshot && saved_snapshot.store === saved ? saved_snapshot.items : [];
  const [scrolling, set_scrolling] = useState(false);
  const recent = all_saved.slice(0, 8);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      clock_refresh();
      refresh_allowance();
      recently_viewed?.list().then(
        (entries) => {
          if (live) set_viewed_snapshot({ store: recently_viewed, items: viewed_items(entries).slice(0, 8) });
        },
        () => {
          if (live) set_viewed_snapshot({ store: recently_viewed, items: [] });
        },
      );
      saved.list().then(
        (items) => {
          if (live) set_saved_snapshot({ store: saved, items });
        },
        () => {
          if (live) set_saved_snapshot({ store: saved, items: [] });
        },
      );
      return () => {
        live = false;
      };
    }, [saved, refresh_allowance, recently_viewed, clock_refresh]),
  );

  const allowance = photos_left_text(photosLeft);
  const hour = clock.now.getHours();
  const name = first_name(user);
  const hello = `${greeting(hour)}${name ? `, ${name}` : ""}`;
  const question = home_question(clock.now);

  return (
    <ScrollView
      style={styles.screen}
      onScrollBeginDrag={() => set_scrolling(true)}
      onScrollEndDrag={() => set_scrolling(false)}
      onMomentumScrollBegin={() => set_scrolling(true)}
      onMomentumScrollEnd={() => set_scrolling(false)}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 32 }}
    >
      <View style={styles.pad}>
        <View accessible accessibilityRole="header" accessibilityLabel={`${hello}. ${question}`}>
          <Text style={type.muted} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {hello}
          </Text>
          <Text style={[type.display, { marginTop: 4 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {question}
          </Text>
        </View>
        {allowance && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{allowance}</Text>
          </View>
        )}
        {/* Search the whole collection, right at the top: it opens Explore with the search box ready. */}
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search recipes"
          accessibilityHint="Opens search in Explore"
          onPress={() => router.push({ pathname: "/explore", params: { search: fresh_open() } })}
          style={({ pressed }) => [styles.searchBar, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="search" size={20} color={colors.muted} accessible={false} />
          <Text style={[type.muted, { fontSize: 16 }]}>Search by recipe or ingredient</Text>
        </Pressable>
        <HomeShortcuts />
      </View>

      <PhotoWall scrolling={scrolling} />

      <TonightCard pairing={pick} now={clock.now} saved_items={all_saved} />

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
                  if (!item.entry || !claim()) return;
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
              style={{ minHeight: 44, minWidth: 44, justifyContent: "center" }}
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
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={see_all}
          hitSlop={10}
          style={{ minHeight: 44, minWidth: 44, justifyContent: "center" }}
          onPress={on_see_all}
        >
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    badge: {
      alignSelf: "flex-start",
      marginTop: 10,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    badgeText: { color: colors.accentInk, fontSize: 13, fontWeight: "600" },
    sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, marginBottom: 12 },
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
