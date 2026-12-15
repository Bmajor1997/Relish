import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PortionLogStore } from "../log/portionLog";
import type { SundayWrap } from "../log/sundayWrap";
import { open_kitchen } from "../planner/kitchen";
import { pressed_style } from "../ui/pressed";
import { SheetModal } from "../ui/SheetModal";
import { Button, fonts, Notice, useTheme } from "../ui/theme";
import { CalorieChart, FoodShapes, PlateDonut, RecipeGallery, WeekDots, weekday, WRAP_INK, WRAP_SOFT, wrap_range } from "./WrapVisuals";
import { WrapShareCard } from "./WrapShareCard";

const SLIDE_MS = 7200;
const STORY_COLORS = ["#9B3C32", "#465638", "#794712", "#562E53", "#8B3931", "#3D543D", "#482343"] as const;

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
  const scale = useSharedValue(1);
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const [watched, set_watched] = useState(false);
  const [opened_at, set_opened_at] = useState<Date | null>(null);
  useEffect(() => {
    let active = true;
    void log.claim_wrap_ring(week).then(
      (status) => {
        if (!active) return;
        set_watched(status === "watched");
        if (status === "new" && !reduced) scale.set(withSequence(withTiming(1.14, { duration: 280 }), withTiming(1, { duration: 360 })));
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [log, week, reduced, scale]);
  const close = () => set_opened_at(null);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open your weekly wrap-up"
        accessibilityHint={watched ? "Already watched" : "A recap of the last seven completed days"}
        onPress={() => set_opened_at(date)}
        style={({ pressed }) => [styles.trigger, pressed_style(pressed)]}
      >
        <Animated.View style={pulse}>
          <LinearGradient colors={watched ? [colors.muted, colors.muted] : ["#F37967", "#F9BA56"]} style={styles.ring}>
            <View style={[styles.ringCore, { backgroundColor: colors.background }]}>
              <Ionicons name="sparkles" size={19} color={watched ? colors.muted : colors.accentInk} accessible={false} />
            </View>
          </LinearGradient>
        </Animated.View>
      </Pressable>
      {opened_at && (
        <SheetModal transparent={false} animation="fade" on_close={close}>
          <WrapStory
            log={log}
            week={week}
            date={opened_at}
            show_calories={show_calories}
            on_watched={() => set_watched(true)}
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
      style={[
        styles.screen,
        { backgroundColor: STORY_COLORS[step % STORY_COLORS.length], paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
      accessibilityViewIsModal
    >
      <FoodShapes />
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
        <Text style={styles.small}>{data && page?.kind !== "intro" ? wrap_range(data) : "Relish wrap-up"}</Text>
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
          <Pressable accessibilityRole="button" accessibilityLabel="Close weekly wrap-up" onPress={on_close} style={styles.trigger}>
            <Ionicons name="close" size={26} color={WRAP_INK} accessible={false} />
          </Pressable>
        </View>
      </View>
      <ScrollView key={step} style={styles.scroll} contentContainerStyle={styles.content}>
        {page && data ? (
          <Animated.View entering={reduced ? FadeIn.duration(160) : FadeInUp.duration(320)} style={styles.slide}>
            <Pressable
              onPress={last ? undefined : () => move(1)}
              onPressIn={() => set_holding(true)}
              onPressOut={() => set_holding(false)}
              onLongPress={() => {}}
              delayLongPress={220}
              accessible={false}
              style={styles.slide}
            >
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.headline}>
                {page.title}
              </Text>
              <Text style={styles.body}>{page.detail}</Text>
              {page.kind === "days" && <WeekDots days={data.days} reduced={reduced} />}
              {page.kind === "calories" && <CalorieChart wrap={data} />}
              {page.kind === "macros" && <PlateDonut macros={data.macros} />}
            </Pressable>
            {page.kind === "favorites" && data.recipes.length > 0 && (
              <>
                <Text style={styles.small}>Relish recipes you logged</Text>
                <RecipeGallery recipes={data.recipes} />
              </>
            )}
            {page.kind === "summary" && <WrapShareCard wrap={data} show_calories={show_calories} />}
          </Animated.View>
        ) : (
          <Notice tone={wrap === "error" ? "error" : undefined}>
            {wrap === "error" ? "Couldn’t load your wrap-up. Close it and try again." : "Getting your week ready…"}
          </Notice>
        )}
      </ScrollView>
      {page && (
        <View style={styles.bottom}>
          {step > 0 && <Button label="Back" variant="secondary" onPress={() => move(-1)} />}
          {page.kind === "summary" ? (
            <Button
              label="Plan next week →"
              onPress={() => {
                on_close();
                open_kitchen("plan");
              }}
            />
          ) : (
            <Button label={last ? "Done" : "Next"} onPress={last ? on_close : () => move(1)} />
          )}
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
    { kind: "days", title: `You logged ${wrap.logged_days} of 7 days`, detail: "Days with food or drinks recorded." },
  ];
  if (show_calories) {
    pages.push({
      kind: "calories",
      title:
        wrap.average === null
          ? "Calories at a glance"
          : `${wrap.average_estimated ? "About " : ""}${wrap.average.toLocaleString()} calories a day`,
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
    title: wrap.favorite ? `${wrap.favorite.count} ${wrap.favorite.count === 1 ? "time" : "times"}` : "Your favorites",
    detail: wrap.favorite ? `You logged ${wrap.favorite.title} most often.` : "Foods and drinks you log will show up here.",
  });
  const best = wrap.most_logged ? `${weekday(wrap.most_logged.date)} had the most food and drink entries. ` : "";
  const produce = `${servings_line(wrap.fruit, wrap.fruit_partial, "fruit")} ${servings_line(wrap.veg, wrap.veg_partial, "vegetables")}`;
  pages.push({
    kind: "highlights",
    title: `${wrap.water_fl_oz.toLocaleString()} fl oz of water`,
    detail: `${best}${produce}`,
  });
  const missed = wrap.days.filter((day) => !day.count).map((day) => weekday(day.date));
  pages.push({
    kind: "summary",
    title: "Your week at a glance",
    detail: missed.length ? `No food or drink log on ${missed.join(", ")}.` : "You recorded food or drinks on all seven days.",
  });
  return pages;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  segments: { flexDirection: "row", gap: 4, paddingHorizontal: 20, paddingTop: 12 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: WRAP_SOFT, overflow: "hidden" },
  segmentFill: { height: 4, backgroundColor: WRAP_INK },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 20, paddingTop: 8 },
  controls: { flexDirection: "row" },
  trigger: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  ring: { width: 44, height: 44, borderRadius: 22, padding: 2 },
  ringCore: { flex: 1, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: 20 },
  slide: { gap: 16 },
  headline: { color: WRAP_INK, fontSize: 32, lineHeight: 38, fontFamily: fonts.display },
  body: { color: WRAP_INK, fontSize: 16, lineHeight: 24 },
  small: { color: WRAP_INK, fontSize: 14, lineHeight: 20 },
  bottom: { paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
});

/** "About 6 servings of fruit." or "Vegetable totals are unknown." for the highlights page. */
export function servings_line(n: number | null, partial: boolean, what: "fruit" | "vegetables"): string {
  if (n === null) return `${what === "fruit" ? "Fruit" : "Vegetable"} totals are unknown.`;
  const amount = Math.round(n * 10) / 10;
  return `${partial ? "At least " : "About "}${amount.toLocaleString()} serving${amount === 1 ? "" : "s"} of ${what}.`;
}
