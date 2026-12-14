// The Weekly Wrap: on Sunday mornings a small round button with a colored ring appears beside Home's greeting. It
// opens last week as a full-screen story: progress segments across the top, tap the right side for the next slide and
// the left for the one before, hold to pause, X to close. Once watched the ring turns gray; when Sunday ends the button
// goes away until next week. Slides advance on their own, except with Reduce motion or a screen reader on, where each
// slide waits for a tap (and nothing moves).
import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sharing from "expo-sharing";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Image, Modal, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import { useApp } from "../../AppContext";
import { tracked_goal } from "../../health/logFacts";
import { useHealthSettings } from "../../health/useHealth";
import { previous_week } from "../../health/weekSummary";
import { MACRO_KEYS, MACRO_LABELS } from "../../health/macros";
import { average_line, weekly_wrap, wrap_open, wrap_week_key, type WeeklyWrap } from "../../health/weeklyWrap";
import { dish_by_id } from "../../recipes/dishById";
import { tick_haptic } from "../../ui/haptics";
import { pressed_style } from "../../ui/pressed";
import { fonts, useTheme } from "../../ui/theme";
import { WRAP_MACRO_COLORS, WrapBars } from "./WrapBars";
import { WrapShapes, type WrapMotif } from "./WrapShapes";
import { WRAP_RING, WRAP_TONES, type WrapToneName } from "./wrapTheme";

export const SLIDE_MS = 6000;
export const wrap_seen_storage_name = (uid: string) => `mealsandmixers.wrap-seen.v1.${encodeURIComponent(uid)}`;

/** The round button beside the greeting. Renders nothing outside Sunday from 6 AM. */
export function WrapButton({ now }: { now: Date }) {
  const { colors, type } = useTheme();
  const { user } = useApp();
  const open_now = wrap_open(now);
  const week = wrap_week_key(now);
  const [seen, set_seen] = useState<string | null>(null);
  const [showing, set_showing] = useState(false);
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  const pulse_style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));
  useEffect(() => {
    if (!user || !open_now) return;
    let live = true;
    AsyncStorage.getItem(wrap_seen_storage_name(user.uid))
      .then((value) => live && set_seen(value))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user, open_now, week]);
  const fresh = seen !== week;
  // One gentle pulse when a new Wrap is waiting; nothing with Reduce motion on.
  useEffect(() => {
    if (open_now && fresh && !reduced)
      pulse.set(withDelay(600, withSequence(withTiming(1.1, { duration: 260 }), withTiming(1, { duration: 260 }))));
  }, [open_now, fresh, reduced, pulse]);
  if (!open_now) return null;
  function open() {
    tick_haptic();
    set_showing(true);
    set_seen(week);
    if (user) AsyncStorage.setItem(wrap_seen_storage_name(user.uid), week).catch(() => undefined);
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fresh ? "Your Weekly Wrap is ready" : "Watch your Weekly Wrap again"}
        accessibilityHint="Opens last week as a short story"
        testID="wrap-button"
        onPress={open}
        style={({ pressed }) => [{ alignItems: "center", gap: 4 }, pressed_style(pressed)]}
        hitSlop={8}
      >
        <Animated.View style={pulse_style}>
          {fresh ? (
            <LinearGradient colors={[...WRAP_RING]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring} testID="wrap-ring-new">
              <View style={[styles.inner, { backgroundColor: colors.background }]}>
                <Ionicons name="sparkles" size={20} color={colors.text} accessible={false} />
              </View>
            </LinearGradient>
          ) : (
            <View style={[styles.ring, { backgroundColor: colors.control }]} testID="wrap-ring-seen">
              <View style={[styles.inner, { backgroundColor: colors.background }]}>
                <Ionicons name="sparkles-outline" size={20} color={colors.muted} accessible={false} />
              </View>
            </View>
          )}
        </Animated.View>
        <Text style={[type.muted, { fontSize: 12, lineHeight: 16 }]} maxFontSizeMultiplier={1.3}>
          Wrap
        </Text>
      </Pressable>
      {showing && <WrapStory now={now} on_close={() => set_showing(false)} />}
    </>
  );
}

type Slide = {
  key: string;
  tone: WrapToneName;
  motif: WrapMotif;
  label: string;
  body: (tone: (typeof WRAP_TONES)[WrapToneName]) => ReactNode;
};

const n = (value: number) => Math.round(value).toLocaleString("en-US");

/** The slides for a week, in order. An empty week gets one friendly slide. Exported for tests. */
export function wrap_slides(wrap: WeeklyWrap, show_calories: boolean): Slide[] {
  const slides: Slide[] = [
    {
      key: "intro",
      tone: "ember",
      motif: "plates",
      label: `Your week in food, ${wrap.range.spoken}`,
      body: (tone) => (
        <>
          <Text style={[styles.kicker, { color: tone.soft }]}>{wrap.range.label}</Text>
          <Text style={[styles.hero, { color: tone.text }]}>Your week in food</Text>
          <Text style={[styles.line, { color: tone.soft }]}>{wrap.empty ? "A quiet one. That's fine too." : "Here's how it went."}</Text>
        </>
      ),
    },
  ];
  if (wrap.empty) {
    slides.push({
      key: "empty",
      tone: "ink",
      motif: "seeds",
      label: "Nothing was logged last week. Log a meal or a drink any day and next Sunday's Wrap tells its story.",
      body: (tone) => (
        <>
          <Text style={[styles.big, { color: tone.text }]}>Fresh start</Text>
          <Text style={[styles.line, { color: tone.soft }]}>
            Nothing was logged last week. Log a meal or a drink any day, and next Sunday&apos;s Wrap tells its story.
          </Text>
        </>
      ),
    });
    return slides;
  }
  slides.push({
    key: "days",
    tone: "saffron",
    motif: "seeds",
    label: `You logged ${wrap.logged_days} of 7 days. ${wrap.days.map((d) => `${d.name} ${d.logged ? "logged" : "not logged"}`).join(", ")}.`,
    body: (tone) => <DaysSlide wrap={wrap} tone={tone} />,
  });
  if (show_calories && wrap.days.some((d) => d.calories !== null))
    slides.push({
      key: "bars",
      tone: "plum",
      motif: "steam",
      label: wrap.average
        ? `About ${n(wrap.average.calories)} calories a day. ${average_line(wrap.average)}`
        : "Calories a day, Sunday to Saturday.",
      body: (tone) => (
        <>
          {wrap.average ? (
            <>
              <Text style={[styles.kicker, { color: tone.soft }]}>Calories a day</Text>
              <Text style={[styles.big, styles.number, { color: tone.text }]}>{`About ${n(wrap.average.calories)}`}</Text>
              <Text style={[styles.line, { color: tone.soft }]}>{average_line(wrap.average)}</Text>
            </>
          ) : (
            <Text style={[styles.big, { color: tone.text }]}>Your days</Text>
          )}
          <View style={{ height: 24 }} />
          <WrapBars days={wrap.days} goal={wrap.average?.goal ?? null} />
        </>
      ),
    });
  if (wrap.plate)
    slides.push({
      key: "plate",
      tone: "sage",
      motif: "plates",
      label: `Your plate: ${MACRO_KEYS.filter((k) => wrap.plate!.shares[k] > 0)
        .map((k) => `${MACRO_LABELS[k]} ${wrap.plate!.shares[k]} percent`)
        .join(", ")}.${wrap.plate.partial ? " Some entries didn't know their macros, so they count as Other." : ""}`,
      body: (tone) => <PlateSlide wrap={wrap} tone={tone} />,
    });
  if (wrap.favorite || wrap.recipes.length)
    slides.push({
      key: "favorites",
      tone: "blush",
      motif: "brush",
      label: [
        wrap.favorite ? `Your go-to: ${wrap.favorite.label}, ${wrap.favorite.count} times.` : "",
        wrap.recipes.length ? `Recipes you cooked: ${wrap.recipes.map((r) => r.label).join(", ")}.` : "",
      ].join(" "),
      body: (tone) => <FavoritesSlide wrap={wrap} tone={tone} />,
    });
  if (wrap.highlights.length)
    slides.push({
      key: "highlights",
      tone: "ink",
      motif: "seeds",
      label: `Highlights: ${wrap.highlights.map((h) => `${h.value} ${h.label}`).join(". ")}.`,
      body: (tone) => (
        <>
          <Text style={[styles.kicker, { color: tone.soft }]}>Highlights</Text>
          <View style={{ gap: 20, marginTop: 12 }}>
            {wrap.highlights.map((h) => (
              <View key={h.key}>
                <Text style={[styles.big, styles.number, { color: tone.text }]}>{h.value}</Text>
                <Text style={[styles.line, { color: tone.soft, marginTop: 0 }]}>{h.label}</Text>
              </View>
            ))}
          </View>
        </>
      ),
    });
  slides.push({ key: "summary", tone: "ink", motif: "plates", label: "Your week, in one card.", body: () => null });
  return slides;
}

function DaysSlide({ wrap, tone }: { wrap: WeeklyWrap; tone: (typeof WRAP_TONES)[WrapToneName] }) {
  return (
    <>
      <Text style={[styles.kicker, { color: tone.soft }]}>Showing up</Text>
      <Text style={[styles.hero, styles.number, { color: tone.text }]}>{`${wrap.logged_days} of 7`}</Text>
      <Text style={[styles.line, { color: tone.soft }]}>{`day${wrap.logged_days === 1 ? "" : "s"} with something logged`}</Text>
      <View style={styles.dots}>
        {wrap.days.map((day, index) => (
          <Dot key={day.day} index={index} on={day.logged} letter={day.short} color={tone.text} />
        ))}
      </View>
    </>
  );
}

function Dot({ index, on, letter, color }: { index: number; on: boolean; letter: string; color: string }) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    fill.set(reduced ? 1 : withDelay(250 + index * 120, withTiming(1, { duration: 260 })));
  }, [fill, index, reduced]);
  const grow = useAnimatedStyle(() => ({ opacity: fill.get(), transform: [{ scale: 0.6 + 0.4 * fill.get() }] }));
  return (
    <View style={{ alignItems: "center", gap: 8 }}>
      <View style={[styles.dot, { borderColor: color }]}>
        {on && <Animated.View testID="wrap-dot-on" style={[StyleSheet.absoluteFill, { backgroundColor: color, borderRadius: 18 }, grow]} />}
      </View>
      <Text style={[styles.dotLetter, { color }]}>{letter}</Text>
    </View>
  );
}

function PlateSlide({ wrap, tone }: { wrap: WeeklyWrap; tone: (typeof WRAP_TONES)[WrapToneName] }) {
  const plate = wrap.plate!;
  const size = 200;
  const stroke = 30;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const used = MACRO_KEYS.filter((key) => plate.shares[key] > 0);
  const arcs = used.map((key, i) => {
    const before = used.slice(0, i).reduce((sum, k) => sum + plate.shares[k], 0);
    return { key, length: (plate.shares[key] / 100) * circumference, offset: -(before / 100) * circumference };
  });
  const top = [...MACRO_KEYS].filter((k) => k !== "other" && k !== "alcohol").sort((a, b) => plate.shares[b] - plate.shares[a])[0];
  return (
    <>
      <Text style={[styles.kicker, { color: tone.soft }]}>Your plate</Text>
      <Text style={[styles.big, { color: tone.text }]}>{`Mostly ${MACRO_LABELS[top].toLowerCase()}`}</Text>
      <View style={{ alignItems: "center", marginVertical: 24 }}>
        <Svg width={size} height={size} accessible={false}>
          {arcs.map((arc) => (
            <Circle
              key={arc.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={WRAP_MACRO_COLORS[arc.key]}
              strokeWidth={stroke}
              strokeDasharray={[arc.length, circumference]}
              strokeDashoffset={arc.offset}
              rotation={-90}
              originX={size / 2}
              originY={size / 2}
            />
          ))}
        </Svg>
      </View>
      <View style={{ gap: 8 }}>
        {MACRO_KEYS.filter((k) => plate.shares[k] > 0).map((k) => (
          <View key={k} style={styles.plateRow}>
            <View style={[styles.swatch, { backgroundColor: WRAP_MACRO_COLORS[k] }]} />
            <Text style={[styles.plateLabel, { color: tone.text }]}>{MACRO_LABELS[k]}</Text>
            <Text style={[styles.plateValue, styles.number, { color: tone.text }]}>{`${plate.shares[k]}%`}</Text>
          </View>
        ))}
      </View>
      {plate.partial && (
        <Text style={[styles.note, { color: tone.soft }]}>Some entries didn&apos;t know their macros, so they count as Other.</Text>
      )}
    </>
  );
}

function FavoritesSlide({ wrap, tone }: { wrap: WeeklyWrap; tone: (typeof WRAP_TONES)[WrapToneName] }) {
  return (
    <>
      {wrap.favorite && (
        <>
          <Text style={[styles.kicker, { color: tone.soft }]}>Your go-to</Text>
          <Text style={[styles.big, { color: tone.text }]}>{wrap.favorite.label}</Text>
          <Text style={[styles.line, { color: tone.soft }]}>{`${wrap.favorite.count} times this week`}</Text>
        </>
      )}
      {wrap.recipes.length > 0 && (
        <>
          <Text style={[styles.kicker, { color: tone.soft, marginTop: wrap.favorite ? 32 : 0 }]}>You cooked</Text>
          <View style={{ gap: 12, marginTop: 12 }}>
            {wrap.recipes.map((recipe) => {
              const dish = dish_by_id(recipe.dish_id);
              return (
                <View key={recipe.label} style={styles.recipeRow}>
                  {dish ? (
                    <Image source={dish.source} style={styles.thumb} accessible={false} />
                  ) : (
                    <View style={[styles.thumb, { backgroundColor: tone.shape }]} />
                  )}
                  <Text style={[styles.recipeName, { color: tone.text }]} numberOfLines={2}>
                    {recipe.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </>
  );
}

/** The last slide: one card to keep or share (as an image), and a way into next week's plan. */
function SummarySlide({ wrap, show_calories, on_plan }: { wrap: WeeklyWrap; show_calories: boolean; on_plan: () => void }) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [sharing, set_sharing] = useState(false);
  const tone = WRAP_TONES.ember;
  async function share() {
    if (sharing) return;
    set_sharing(true);
    try {
      const uri = await captureRef(card as unknown as Parameters<typeof captureRef>[0], { format: "png", quality: 1, result: "tmpfile" });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share your Weekly Wrap" });
    } catch {
      // Sharing is optional; a failure leaves the card on screen.
    } finally {
      set_sharing(false);
    }
  }
  const facts = [
    { value: `${wrap.logged_days}/7`, label: "days logged" },
    ...(show_calories && wrap.average ? [{ value: n(wrap.average.calories), label: "calories a day" }] : []),
    ...(wrap.plate ? [{ value: `${wrap.plate.grams.protein_g} g`, label: wrap.plate.partial ? "protein, at least" : "protein" }] : []),
    ...wrap.highlights.filter((h) => h.key === "water").map((h) => ({ value: h.value, label: h.label })),
  ].slice(0, 4);
  return (
    <View style={{ flex: 1, justifyContent: "center", gap: 24 }}>
      <View ref={card} collapsable={false} style={[styles.card, { backgroundColor: tone.background }]} testID="wrap-card">
        <WrapShapes motif="plates" color={tone.shape} />
        <Text style={[styles.kicker, { color: tone.soft }]}>{`Weekly Wrap · ${wrap.range.label}`}</Text>
        <Text style={[styles.big, { color: tone.text, marginBottom: 16 }]}>My week in food</Text>
        <View style={styles.facts}>
          {facts.map((fact) => (
            <View key={fact.label} style={styles.fact}>
              <Text style={[styles.factValue, styles.number, { color: tone.text }]}>{fact.value}</Text>
              <Text style={[styles.factLabel, { color: tone.soft }]}>{fact.label}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share as an image"
          disabled={sharing}
          onPress={() => void share()}
          style={({ pressed }) => [styles.action, { backgroundColor: "#FFFFFF" }, pressed_style(pressed)]}
        >
          <Ionicons name="share-outline" size={20} color="#121216" accessible={false} />
          <Text style={[styles.actionText, { color: "#121216" }]}>Share</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Plan next week"
          onPress={on_plan}
          style={({ pressed }) => [styles.action, styles.actionOutline, pressed_style(pressed)]}
        >
          <Text style={[styles.actionText, { color: "#FFFFFF" }]}>Plan next week</Text>
          <Ionicons name="arrow-forward" size={20} color="#FFFFFF" accessible={false} />
        </Pressable>
      </View>
    </View>
  );
}

function WrapStory({ now, on_close }: { now: Date; on_close: () => void }) {
  const insets = useSafeAreaInsets();
  const { log, show_calories, goal_source } = useStoryData();
  const [wrap, set_wrap] = useState<WeeklyWrap | null>(null);
  const [index, set_index] = useState(0);
  const [elapsed, set_elapsed] = useState(0);
  const [held, set_held] = useState(false);
  const reduced = useReducedMotion();
  const [reader, set_reader] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled()
      .then(set_reader)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      const days = previous_week(now);
      try {
        if (!log) throw new Error("No log");
        const [entries, water, goals] = await Promise.all([log.list(), log.water_days(days), goal_source()]);
        if (live) set_wrap(weekly_wrap(entries, water, now, tracked_goal(goals)));
      } catch {
        if (live) set_wrap(weekly_wrap([], {}, now, null));
      }
    })();
    return () => {
      live = false;
    };
    // The week is fixed while the story is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const slides = useMemo(() => (wrap ? wrap_slides(wrap, show_calories) : []), [wrap, show_calories]);
  const auto = !reduced && !reader;
  const spent = useRef(0);
  const go = useCallback(
    (next: number) => {
      if (next >= slides.length) return on_close();
      spent.current = 0;
      set_index(Math.max(0, next));
      set_elapsed(0);
    },
    [slides.length, on_close],
  );
  // The progress clock: it stops while held, and on the last slide (the card waits for the person).
  useEffect(() => {
    if (!auto || held || !slides.length || index === slides.length - 1) return;
    const timer = setInterval(() => {
      spent.current += 100;
      if (spent.current >= SLIDE_MS) go(index + 1);
      else set_elapsed(spent.current);
    }, 100);
    return () => clearInterval(timer);
  }, [auto, held, slides.length, index, go]);
  // Each slide's words rise in gently; with Reduce motion they're simply there.
  const enter = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    enter.set(0);
    enter.set(withTiming(1, { duration: 360 }));
    const slide = slides[index];
    if (slide) AccessibilityInfo.announceForAccessibility(slide.label);
  }, [index, enter, reduced, slides]);
  const enter_style = useAnimatedStyle(() => ({ opacity: enter.get(), transform: [{ translateY: (1 - enter.get()) * 16 }] }));
  const slide = slides[index];
  const tone = slide ? WRAP_TONES[slide.tone] : WRAP_TONES.ink;
  return (
    <Modal visible animationType={reduced ? "none" : "fade"} onRequestClose={on_close} statusBarTranslucent>
      <StatusBar barStyle={tone.text === "#FFFFFF" || tone.text.startsWith("#F") ? "light-content" : "dark-content"} />
      <View style={[styles.story, { backgroundColor: tone.background }]} testID="wrap-story">
        {slide && <WrapShapes motif={slide.motif} color={tone.shape} />}
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.segments} accessible accessibilityLabel={`Slide ${index + 1} of ${slides.length}`}>
            {slides.map((s, i) => (
              <View key={s.key} style={[styles.segment, { backgroundColor: `${tone.text}40` }]}>
                <View
                  style={{
                    height: "100%",
                    borderRadius: 2,
                    backgroundColor: tone.text,
                    width: i < index ? "100%" : i > index ? "0%" : auto ? `${Math.min(100, (elapsed / SLIDE_MS) * 100)}%` : "100%",
                  }}
                />
              </View>
            ))}
          </View>
          <View style={styles.bar}>
            <Text style={[styles.brand, { color: tone.text }]}>Weekly Wrap</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Weekly Wrap"
              onPress={on_close}
              hitSlop={12}
              style={styles.close}
            >
              <Ionicons name="close" size={24} color={tone.text} accessible={false} />
            </Pressable>
          </View>
        </View>
        {/* Tap zones: the left third goes back, the rest goes forward; holding anywhere pauses. */}
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPressIn={() => set_held(true)}
          onPressOut={() => set_held(false)}
          onPress={(event) => {
            const x = event.nativeEvent.locationX;
            go(x < 120 ? index - 1 : index + 1);
          }}
          delayLongPress={250}
          onLongPress={() => set_held(true)}
        />
        <Animated.View pointerEvents="box-none" style={[styles.body, { paddingBottom: insets.bottom + 24 }, enter_style]}>
          {!wrap ? null : slide?.key === "summary" ? (
            <SummarySlide
              wrap={wrap}
              show_calories={show_calories}
              on_plan={() => {
                on_close();
                router.push("/plan");
              }}
            />
          ) : (
            <View pointerEvents="box-none" accessible accessibilityLabel={slide?.label}>
              {slide?.body(tone)}
            </View>
          )}
        </Animated.View>
        {!auto && slide && slide.key !== "summary" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            onPress={() => go(index + 1)}
            style={[styles.next, { bottom: insets.bottom + 24, borderColor: tone.text }]}
          >
            <Text style={[styles.actionText, { color: tone.text }]}>Next</Text>
            <Ionicons name="arrow-forward" size={20} color={tone.text} accessible={false} />
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

function useStoryData() {
  const { log } = useApp();
  const { show_calories } = useHealthSettings();
  const goal_source = useCallback(async () => (log ? log.get_goals() : null), [log]);
  return { log, show_calories, goal_source };
}

const styles = StyleSheet.create({
  ring: { width: 44, height: 44, borderRadius: 22, padding: 2, alignItems: "center", justifyContent: "center" },
  inner: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  story: { flex: 1 },
  top: { paddingHorizontal: 16, gap: 12, zIndex: 2 },
  segments: { flexDirection: "row", gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden" },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontFamily: fonts.displayMedium, fontSize: 16 },
  close: { minWidth: 44, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
  body: { flex: 1, paddingHorizontal: 28, justifyContent: "center", zIndex: 1 },
  kicker: { fontSize: 14, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 8 },
  hero: { fontFamily: fonts.display, fontSize: 56, lineHeight: 64 },
  big: { fontFamily: fonts.display, fontSize: 40, lineHeight: 48 },
  line: { fontSize: 18, lineHeight: 26, marginTop: 12 },
  number: { fontVariant: ["tabular-nums"] },
  note: { fontSize: 14, lineHeight: 20, marginTop: 16 },
  dots: { flexDirection: "row", justifyContent: "space-between", marginTop: 40 },
  dot: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, overflow: "hidden" },
  dotLetter: { fontSize: 14, fontWeight: "700" },
  plateRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  swatch: { width: 16, height: 16, borderRadius: 4 },
  plateLabel: { flex: 1, fontSize: 18 },
  plateValue: { fontSize: 18, fontWeight: "700" },
  recipeRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  thumb: { width: 64, height: 64, borderRadius: 16 },
  recipeName: { flex: 1, fontFamily: fonts.displayMedium, fontSize: 20, lineHeight: 26 },
  card: { borderRadius: 28, padding: 24, overflow: "hidden", minHeight: 320, justifyContent: "flex-end" },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  fact: { width: "50%" },
  factValue: { fontFamily: fonts.display, fontSize: 32, lineHeight: 40 },
  factLabel: { fontSize: 14 },
  action: {
    flex: 1,
    minHeight: 52,
    borderRadius: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  actionOutline: { borderWidth: 1.5, borderColor: "#FFFFFF" },
  actionText: { fontSize: 16, fontWeight: "700" },
  next: {
    position: "absolute",
    right: 24,
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    zIndex: 3,
  },
});
