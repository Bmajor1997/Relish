import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PortionLogStore } from "../log/portionLog";
import type { SundayWrap } from "../log/sundayWrap";
import { open_kitchen } from "../planner/kitchen";
import { pressed_style } from "../ui/pressed";
import { SheetModal } from "../ui/SheetModal";
import { fonts, useTheme } from "../ui/theme";
import { CalorieChart, HighlightTiles, PlateDonut, RecipeGallery, WeekDots, weekday, WRAP_INK, WRAP_SOFT, wrap_range } from "./WrapVisuals";
import { AnimatedWrapMark, WrapGlow, WrapMark, WRAP_BASE, type RingState } from "./WrapBrand";
import { WrapShareCard } from "./WrapShareCard";

const SLIDE_MS = 7200;
/** The bounce stops after this much time on Home per visit: motion over 5 seconds must stop, and it saves battery. */
export const BOUNCE_BUDGET_MS = 30_000;

type RingStatus = "new" | "unwatched" | "watched";
const BACK_ACTION = [{ name: "back", label: "Previous page" }];

export function SundayWrapButton({
  log,
  week,
  date,
  show_calories,
}: {
  log: PortionLogStore;
  week: string;
  date: Date;
  show_calories: boolean;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [status, set_status] = useState<RingStatus | null>(null);
  const [opened_at, set_opened_at] = useState<Date | null>(null);
  const [focused, set_focused] = useState(true);
  const [foreground, set_foreground] = useState(AppState.currentState !== "background");
  const [tired, set_tired] = useState(false);
  const spent = useRef(0);
  const watched = status === "watched";
  useEffect(() => {
    let active = true;
    void log.claim_wrap_ring(week).then(
      // A tap while the claim is still loading has already marked the Wrap watched: keep that.
      (claimed) => {
        if (active) set_status((current) => (current === "watched" ? current : claimed));
      },
      () => {
        if (active) set_status((current) => (current === "watched" ? current : "unwatched"));
      },
    );
    return () => {
      active = false;
    };
  }, [log, week]);
  // Each time Home shows, the bounce gets a fresh 30 seconds; it pauses while Home is hidden.
  useFocusEffect(
    useCallback(() => {
      spent.current = 0;
      set_tired(false);
      set_focused(true);
      return () => set_focused(false);
    }, []),
  );
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => set_foreground(state === "active"));
    return () => listener.remove();
  }, []);
  const visible_bounce = status !== null && !watched && !reduced && focused && foreground && !opened_at;
  useEffect(() => {
    if (!visible_bounce) return;
    const started = Date.now();
    const timer = setTimeout(() => set_tired(true), Math.max(0, BOUNCE_BUDGET_MS - spent.current));
    return () => {
      clearTimeout(timer);
      spent.current += Date.now() - started;
    };
  }, [visible_bounce]);
  const ring: RingState = status === null ? "none" : status === "new" ? "draw" : "full";
  const open = () => {
    // Opening the Wrap stops the bounce for good: the ring turns gray, now and on later visits.
    if (!watched) {
      set_status("watched");
      void log.mark_wrap_watched(week).catch(() => {});
    }
    set_opened_at(date);
  };
  const close = () => set_opened_at(null);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open your Weekly Wrap"
        accessibilityHint={watched ? "Already watched" : "A recap of last week"}
        onPress={open}
        style={({ pressed }) => [styles.trigger, pressed_style(pressed)]}
      >
        <AnimatedWrapMark size={32} ring={ring} muted={watched ? colors.muted : undefined} bounce={visible_bounce && !tired} />
      </Pressable>
      {opened_at && (
        <SheetModal transparent={false} animation="fade" on_close={close}>
          <WrapStory
            log={log}
            week={week}
            date={opened_at}
            show_calories={show_calories}
            on_watched={() => set_status("watched")}
            on_close={close}
          />
        </SheetModal>
      )}
    </>
  );
}

type StoryPage = {
  title: string;
  detail: string;
  number?: { value: number; prefix?: string; suffix: string };
  kind: "intro" | "days" | "calories" | "macros" | "favorites" | "highlights" | "summary" | "empty";
};

function WrapStory({
  log,
  week,
  date,
  show_calories,
  on_watched,
  on_close,
}: {
  log: PortionLogStore;
  week: string;
  date: Date;
  show_calories: boolean;
  on_watched: () => void;
  on_close: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [wrap, set_wrap] = useState<SundayWrap | null | "error">(null);
  const [{ step, elapsed }, set_position] = useState({ step: 0, elapsed: 0 });
  const [holding, set_holding] = useState(false);
  const [paused, set_paused] = useState(false);
  const [foreground, set_foreground] = useState(AppState.currentState !== "background");
  const marked = useRef(false);

  useEffect(() => {
    let active = true;
    void log.get_sunday_wrap(date).then(
      (result) => {
        if (active) set_wrap(result ?? "error");
      },
      () => {
        if (active) set_wrap("error");
      },
    );
    return () => {
      active = false;
    };
  }, [log, date]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => set_foreground(state === "active"));
    return () => listener.remove();
  }, []);

  const data = wrap && wrap !== "error" ? wrap : null;
  const pages = data ? story_pages(data, show_calories) : [];
  const page = pages[step];
  const last = !!page && step === pages.length - 1;
  const playing = !!page && !last && !holding && !paused && foreground;
  const move = (delta: number) => {
    set_position((current) => ({ step: Math.max(0, Math.min(pages.length - 1, current.step + delta)), elapsed: 0 }));
  };
  useEffect(() => {
    if (!playing) return;
    let previous = Date.now();
    const timer = setInterval(() => {
      const current = Date.now();
      const delta = current - previous;
      previous = current;
      set_position((position) => {
        if (position.step !== step) return position;
        const elapsed = position.elapsed + delta;
        return elapsed >= SLIDE_MS ? { step: step + 1, elapsed: 0 } : { step, elapsed };
      });
    }, 100);
    return () => clearInterval(timer);
  }, [playing, step]);
  useEffect(() => {
    if (!last || marked.current) return;
    marked.current = true;
    void log.mark_wrap_watched(week).then(on_watched, on_watched);
  }, [last, log, on_watched, week]);

  return (
    <View
      style={[styles.screen, { backgroundColor: WRAP_BASE, paddingTop: insets.top, paddingBottom: insets.bottom }]}
      accessibilityViewIsModal
    >
      <WrapGlow step={step} />
      {page && (
        <View style={styles.segments} accessible accessibilityLabel={`Slide ${step + 1} of ${pages.length}`}>
          {pages.map(({ kind }, index) => (
            <View key={kind} style={styles.segment}>
              <View
                style={[
                  styles.segmentFill,
                  { width: `${index < step || (index === step && last) ? 100 : index === step ? (elapsed / SLIDE_MS) * 100 : 0}%` },
                ]}
              />
            </View>
          ))}
        </View>
      )}
      <View style={styles.top}>
        <Text style={styles.small}>Weekly Wrap</Text>
        <View style={styles.controls}>
          {page && !last && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={paused ? "Resume story" : "Pause story"}
              onPress={() => set_paused(!paused)}
              style={styles.trigger}
            >
              <Ionicons name={paused ? "play" : "pause"} size={22} color={WRAP_INK} accessible={false} />
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Close Weekly Wrap" onPress={on_close} style={styles.trigger}>
            <Ionicons name="close" size={26} color={WRAP_INK} accessible={false} />
          </Pressable>
        </View>
      </View>
      <ScrollView key={step} style={styles.scroll} contentContainerStyle={styles.content}>
        {page && data ? (
          <Animated.View entering={reduced ? undefined : FadeIn.duration(160)} style={styles.pageBody}>
            <Pressable
              testID="weekly-wrap-page"
              onPress={(event) => move(event.nativeEvent.pageX < width / 2 ? -1 : 1)}
              onPressIn={() => set_holding(true)}
              onPressOut={() => set_holding(false)}
              onLongPress={() => {}}
              delayLongPress={220}
              accessible={false}
              style={styles.pageTap}
            >
              <PageContent page={page} data={data} reduced={reduced} show_calories={show_calories} />
            </Pressable>
            {page.kind === "summary" && <WrapShareCard wrap={data} show_calories={show_calories} />}
          </Animated.View>
        ) : (
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {wrap === "error" ? "Couldn’t load your Weekly Wrap. Close it and try again." : "Getting your Weekly Wrap ready…"}
          </Text>
        )}
      </ScrollView>
      {page && (
        <View style={styles.bottom}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={page.kind === "summary" ? "Plan next week" : last ? "Done" : "Next"}
            accessibilityActions={step > 0 ? BACK_ACTION : undefined}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === "back") move(-1);
            }}
            onPress={() => {
              if (!last) return move(1);
              on_close();
              if (page.kind === "summary") open_kitchen("plan");
            }}
            style={({ pressed }) => [
              styles.next,
              last && styles.finalAction,
              page.kind === "summary" && styles.planAction,
              pressed_style(pressed),
            ]}
          >
            <Text style={page.kind === "summary" ? styles.planText : styles.small}>
              {page.kind === "summary" ? "Plan next week" : last ? "Done" : "Next →"}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function story_pages(wrap: SundayWrap, show_calories: boolean): StoryPage[] {
  if (!wrap.logged_days && !wrap.water_fl_oz) {
    return [{ kind: "empty", title: "A quiet week", detail: "Nothing was logged last week. Your next recap will be here on Sunday." }];
  }
  const pages: StoryPage[] = [
    { kind: "intro", title: "Your week in food", detail: wrap_range(wrap) },
    {
      kind: "days",
      title: `You logged ${wrap.logged_days} of 7 days`,
      detail: "Days with food or drinks recorded.",
      number: { value: wrap.logged_days, prefix: "You logged ", suffix: " of 7 days" },
    },
  ];
  if (show_calories) {
    pages.push({
      kind: "calories",
      title:
        wrap.average === null
          ? "Calories at a glance"
          : `${wrap.average_estimated ? "About " : ""}${wrap.average.toLocaleString()} calories a day`,
      ...(wrap.average === null
        ? {}
        : { number: { value: wrap.average, prefix: wrap.average_estimated ? "About " : "", suffix: " calories a day" } }),
      detail:
        wrap.average === null
          ? "There weren’t any complete calorie days to average."
          : wrap.goal === null
            ? `Average from the ${wrap.complete_days} ${wrap.complete_days === 1 ? "day" : "days"} with complete totals.`
            : `On track ${wrap.on_track} of ${wrap.complete_days} ${wrap.complete_days === 1 ? "day" : "days"} with complete totals, using your current daily goal.`,
    });
  }
  pages.push({
    kind: "macros",
    title: "Your plate",
    detail: wrap.macros.every((macro) => macro.grams === null)
      ? "No macro amounts were recorded."
      : wrap.macros.some((macro) => macro.partial)
        ? "Known protein, carbs and fat. Some entries are missing nutrition details."
        : "The share of energy from protein, carbs and fat you logged.",
  });
  pages.push({
    kind: "favorites",
    title: wrap.favorite ? `${wrap.favorite.count} times` : "What you had this week",
    detail: wrap.favorite ? `You logged ${wrap.favorite.title} most often.` : "Foods and drinks from your log.",
    ...(wrap.favorite ? { number: { value: wrap.favorite.count, suffix: " times" } } : {}),
  });
  const best = wrap.most_logged ? `${weekday(wrap.most_logged.date)} had the most entries.` : "";
  pages.push({
    kind: "highlights",
    title: "What you logged",
    detail: [best, wrap.fruit === null && wrap.veg === null ? "Fruit and vegetable totals are unknown." : ""].filter(Boolean).join(" "),
  });
  const missed = wrap.days.filter((day) => !day.count).map((day) => weekday(day.date));
  pages.push({
    kind: "summary",
    title: "Your week at a glance",
    detail: missed.length ? `No food or drink log on ${missed.join(", ")}.` : "You recorded food or drinks on all seven days.",
  });
  return pages;
}

const PAGE_LABELS: Record<StoryPage["kind"], string> = {
  intro: "Your recap",
  days: "Days logged",
  calories: "Calories",
  macros: "Macros",
  favorites: "Favorites",
  highlights: "Highlights",
  summary: "Summary",
  empty: "Your recap",
};

function PageContent({
  page,
  data,
  reduced,
  show_calories,
}: {
  page: StoryPage;
  data: SundayWrap;
  reduced: boolean;
  show_calories: boolean;
}) {
  const [progress, set_progress] = useState(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const portion = Math.min(1, (Date.now() - start) / 600);
      set_progress(1 - (1 - portion) ** 3);
      if (portion === 1) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [reduced]);
  const shown = reduced ? 1 : progress;
  const number = page.number;
  const headline = number ? `${number.prefix ?? ""}${Math.round(number.value * shown).toLocaleString()}${number.suffix}` : page.title;
  const teaser = [
    data.logged_days ? `${data.logged_days} ${data.logged_days === 1 ? "day" : "days"} logged` : "",
    show_calories && data.total !== null
      ? `${data.total_partial ? "At least " : data.total_estimated ? "About " : ""}${data.total.toLocaleString()} calories`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {(page.kind === "intro" || page.kind === "empty") && <WrapMark size={56} />}
      <Text style={styles.eyebrow}>{page.kind === "favorites" && !data.favorite ? "This week" : PAGE_LABELS[page.kind]}</Text>
      <Text
        accessibilityRole="header"
        accessibilityLabel={page.title}
        style={[styles.headline, page.kind === "intro" && styles.introTitle]}
      >
        {headline}
      </Text>
      {!!page.detail && <Text style={styles.body}>{page.detail}</Text>}
      {page.kind === "intro" && !!teaser && <Text style={styles.body}>{teaser}</Text>}
      {page.kind === "days" && <WeekDots days={data.days} reduced={reduced} />}
      {page.kind === "calories" && <CalorieChart wrap={data} progress={shown} />}
      {page.kind === "macros" && <PlateDonut macros={data.macros} progress={shown} />}
      {page.kind === "favorites" && <RecipeGallery recipes={data.recipes} foods={data.text_foods} />}
      {page.kind === "highlights" && <HighlightTiles wrap={data} progress={shown} />}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  segments: { flexDirection: "row", gap: 4, paddingHorizontal: 20, paddingTop: 12 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: WRAP_SOFT, overflow: "hidden" },
  segmentFill: { height: 4, backgroundColor: WRAP_INK },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 20, paddingTop: 8 },
  controls: { flexDirection: "row" },
  trigger: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: 20 },
  pageBody: { flexGrow: 1, gap: 16 },
  pageTap: { flexGrow: 1, justifyContent: "center", gap: 16 },
  headline: { color: WRAP_INK, fontSize: 28, lineHeight: 36, fontFamily: fonts.display },
  eyebrow: { color: "#FFCD8B", fontSize: 14 },
  introTitle: { fontSize: 32, lineHeight: 40 },
  body: { color: WRAP_INK, fontSize: 16, lineHeight: 24 },
  small: { color: WRAP_INK, fontSize: 14, lineHeight: 20 },
  bottom: { paddingHorizontal: 20, paddingVertical: 8, alignItems: "flex-end" },
  next: { minWidth: 44, minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  finalAction: { backgroundColor: "#FFFFFF26", borderRadius: 14 },
  // The summary's main action: full width in the brand coral, above "Share image".
  planAction: { alignSelf: "stretch", alignItems: "center", minHeight: 52, backgroundColor: "#F37967" },
  planText: { color: "#2B0A06", fontSize: 16, lineHeight: 22, fontWeight: "700" },
});
