import { useRecipeOpenGuard } from "../../recipes/useRecipeOpenGuard";
import { RecipeCover } from "../../ui/RecipeCover";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../../AppContext";
import { photos_left_text, useCamera } from "../../camera/CameraProvider";
import { card_title, row_dishes } from "../../recipes/cardLabel";
import { dish_minutes, is_dry_january, local_day } from "../../recipes/shelves";
import { home_rows, home_sections, type HomeRow } from "../../health/rows";
import { ROW_CARD_BADGE_LIMIT } from "../../health/rules";
import { tonights_pick_for } from "../../health/tonight";
import { useHealthSettings } from "../../health/useHealth";
import { type SavedRecipe } from "../../recipes/types";
import { first_working, generated_as_current, saved_photo_of, type ViewedItem, viewed_items } from "../../recipes/recentItems";
import { useCardBadges, useCardCalories, useOpenWallDish, useOpeningDiet } from "../../recipes/useOpenWallDish";
import { useOnboarding } from "../../onboarding/OnboardingProvider";
import { open_kitchen } from "../../planner/kitchen";
import { first_name, home_question } from "../../home/homeCopy";
import { TonightCard } from "../../home/TonightCard";
import { day_key } from "../../planner/mealPlan";
import { wrap_available } from "../../log/sundayWrap";
import { SundayWrapButton } from "../../home/SundayWrapButton";
import { greeting } from "../../ui/greeting";
import { PhotoCard } from "../../ui/PhotoCard";
import { SavedCard } from "../../saved/SavedCard";
import { useTheme, useThemedStyles, type Palette } from "../../ui/theme";
import { PhotoWall } from "../../ui/PhotoWall";
import { useLocalClock } from "../../ui/useLocalClock";
import { pressed_style } from "../../ui/pressed";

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

const NO_PANTRY: string[] = [];

export default function HomeScreen() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { user, log, saved, set_current, recent: recently_viewed, pantry } = useApp();
  const open = useOpenWallDish();
  const { claim } = useRecipeOpenGuard(useApp().recipe_requests);
  // Home can stay open overnight, so the greeting and the day's picks follow the clock, not the first render.
  const clock = useLocalClock();
  const clock_refresh = clock.refresh;
  const day = local_day(clock.now);
  // The day's pairing, or a nearby one that matches more of the person's health goals (none: the day's own).
  const { goals, show_calories } = useHealthSettings();
  // Its drink comes from the pantry when there is something to drink in it, so the card waits for the pantry to be read.
  const [pantry_snapshot, set_pantry_snapshot] = useState<{ store: typeof pantry; names: string[] } | null>(null);
  const pantry_names = !pantry ? NO_PANTRY : pantry_snapshot?.store === pantry ? pantry_snapshot.names : null;
  const pick = useMemo(() => (pantry_names ? tonights_pick_for(day, goals, pantry_names) : null), [day, goals, pantry_names]);
  // More of what the person chose in the first-launch tour: cocktails, meals, or an even mix.
  const mix = useOnboarding().values.interest;
  // Each card's badge is for the recipe it opens (a Premium vegetarian or vegan opens that version, and a drink in
  // an alcohol-free row opens its alcohol-free version): see HomeCards.
  const opening_diet = useOpeningDiet();
  // In January, "Dry January" may take the place of one general row.
  const january = is_dry_january(clock.now);
  // "For you" (from the person's goals, the same rows Explore puts first) and two general rows for their mix.
  const rows = useMemo(
    () =>
      // A goal row keeps a dish only when the version it opens earns the row's badge, as in Explore.
      home_rows(day, goals, mix, { show_calories, january }, (id) => row_dishes(id, opening_diet)),
    [day, goals, mix, show_calories, january, opening_diet],
  );
  const for_you = rows.find((row) => row.id === "for-you");
  const general = rows.filter((row) => row.id !== "for-you");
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
      pantry?.list().then(
        (items) => {
          if (live) set_pantry_snapshot({ store: pantry, names: items.map((item) => item.name) });
        },
        () => {
          if (live) set_pantry_snapshot({ store: pantry, names: [] });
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
    }, [saved, pantry, refresh_allowance, recently_viewed, clock_refresh]),
  );

  const allowance = photos_left_text(photosLeft);
  // Greeting, search, shortcuts, photo wall and Tonight's pick are always there; the rest only when it has something.
  const sections = home_sections({ for_you: !!for_you, recent: viewed.length > 0, saved: recent.length > 0, rows: general.length > 0 });
  const hour = clock.now.getHours();
  const name = first_name(user);
  const hello = `${greeting(hour)}${name ? `, ${name}` : ""}`;
  const question = home_question(clock.now);
  // The Weekly Wrap can be turned off in Settings → Log & nutrition.
  const wrap_on = useOnboarding().values.weekly_wrap !== false;
  const sunday = Boolean(user && log && wrap_on && wrap_available(clock.now));

  return (
    <View style={styles.screen}>
      {/* A solid strip behind the status bar, so scrolled content never runs under the clock. */}
      <View testID="home-status-bar" accessible={false} style={[styles.statusBar, { height: insets.top }]} />
      <ScrollView
        style={styles.scroll}
        onScrollBeginDrag={() => set_scrolling(true)}
        onScrollEndDrag={() => set_scrolling(false)}
        onMomentumScrollBegin={() => set_scrolling(true)}
        onMomentumScrollEnd={() => set_scrolling(false)}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
      >
        <View style={styles.pad}>
          <View
            accessible={!sunday}
            accessibilityRole={sunday ? undefined : "header"}
            accessibilityLabel={sunday ? undefined : `${hello}. ${question}`}
          >
            <Text
              style={type.muted}
              accessibilityElementsHidden={!sunday}
              importantForAccessibility={sunday ? "auto" : "no-hide-descendants"}
            >
              {hello}
            </Text>
            <View style={styles.homeHeadline}>
              <Text
                style={[type.display, styles.headlineText]}
                accessibilityRole={sunday ? "header" : undefined}
                accessibilityElementsHidden={!sunday}
                importantForAccessibility={sunday ? "auto" : "no-hide-descendants"}
              >
                {question}
              </Text>
              {sunday && log && (
                <SundayWrapButton
                  key={`${user?.uid}:${day}`}
                  log={log}
                  week={day_key(clock.now)}
                  date={clock.now}
                  show_calories={show_calories}
                />
              )}
            </View>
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
            style={({ pressed }) => [styles.searchBar, pressed_style(pressed)]}
          >
            <Ionicons name="search" size={20} color={colors.muted} accessible={false} />
            <Text style={[type.muted, { fontSize: 16 }]}>Search by recipe or ingredient</Text>
          </Pressable>
        </View>

        <PhotoWall scrolling={scrolling} />

        {pick && <TonightCard pairing={pick} now={clock.now} saved_items={all_saved} />}

        {sections.map((section) => {
          if (section === "for-you" && for_you) return <HomeCards key="for-you" row={for_you} />;
          if (section === "rows") return general.map((row) => <HomeCards key={row.id} row={row} />);
          if (section === "recent")
            return (
              <View key="recent">
                <SectionHeader title="Recently viewed" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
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
                      style={({ pressed }) => [styles.recentChip, pressed_style(pressed)]}
                    >
                      <RecentPhoto item={item} saved_photo={saved_photo_of(item, all_saved)} style={styles.recentPhoto} />
                      <Text style={[type.body, { maxWidth: 140 }]} numberOfLines={2}>
                        {item.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            );
          if (section === "saved")
            return (
              <View key="saved">
                <SectionHeader title="Saved" see_all="See all saved recipes" on_see_all={() => open_kitchen("saved")} />
                <FlatList
                  horizontal
                  data={recent}
                  keyExtractor={(item) => item.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
                  renderItem={({ item }) => <SavedCard item={item} width={160} height={200} badge_limit={ROW_CARD_BADGE_LIMIT} />}
                />
              </View>
            );
          return null;
        })}
      </ScrollView>
    </View>
  );
}

/** One of Home's rows of photo cards: "For you" or a general row, with one badge per card at most. */
function HomeCards({ row }: { row: HomeRow }) {
  const open = useOpenWallDish();
  const badges_for = useCardBadges();
  const calories_for = useCardCalories();
  return (
    <View testID={`home-row-${row.id}`}>
      <SectionHeader
        title={row.title}
        note={row.note}
        see_all={row.see_all ? `See all ${row.title.toLowerCase()}` : undefined}
        // A fresh "open" each time, so Explore shows the row afresh even if it last showed the same one.
        on_see_all={
          row.see_all ? () => router.navigate({ pathname: "/explore", params: { shelf: row.see_all, open: fresh_open() } }) : undefined
        }
      />
      <FlatList
        horizontal
        data={row.cards}
        keyExtractor={(item) => item.dish.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
        renderItem={({ item }) => (
          <PhotoCard
            title={card_title(item.dish, item.alcohol_free)}
            kind={item.dish.kind}
            minutes={dish_minutes(item.dish)}
            photoUri={null}
            photoSource={item.dish.source}
            width={150}
            height={180}
            onPress={() => void open(item.dish, { alcohol_free: item.alcohol_free })}
            badges={badges_for(item.dish, ROW_CARD_BADGE_LIMIT, item.alcohol_free)}
            details={calories_for(item.dish, item.alcohol_free)}
          />
        )}
      />
    </View>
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
  const { colors, type } = useTheme();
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={styles.seeAll}>See all</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} accessible={false} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    statusBar: { backgroundColor: colors.background },
    scroll: { flex: 1 },
    pad: { paddingHorizontal: 20 },
    homeHeadline: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
    headlineText: { flex: 1 },
    badge: {
      alignSelf: "flex-start",
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    badgeText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
    sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, marginBottom: 12 },
    searchBar: {
      marginTop: 16,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    recentChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 8,
      paddingRight: 16,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    recentPhoto: { width: 44, height: 44, borderRadius: 10 },
    seeAll: { color: colors.text, fontSize: 14, fontWeight: "600" },
  });
