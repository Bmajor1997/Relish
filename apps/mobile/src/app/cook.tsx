// Cooking mode, on the recipe's own blurred photo: the step someone is on is bright and large, with only what it needs, and
// the steps before and after it are there in grey. A long step is split into parts. A swipe turns to the next step or back,
// Previous and Next do the same from one place at the bottom, and a tap on a grey step goes there. A running timer follows from
// step to step, the phone reads a step aloud, and the whole ingredient list is one tap away.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo,
  AppState,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  Vibration,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { session_key_of, useCookSession, useKeptPlaces, type CookTimer } from "../cook/cookSession";
import type { ReadyRecipe } from "../cook/keptPlaces";
import { PhotoBackdrop } from "../cook/PhotoBackdrop";
import { OTHER_STEP } from "../cook/photoPalette";
import { StepSwipe } from "../cook/StepSwipe";
import { spoken_text } from "../cook/spoken";
import { clock_text, cook_screens, shared_ingredients, step_ingredients, step_parts, step_timers, timer_name } from "../cook/steps";
import { alert_state, fix_alerts, type AlertState } from "../cook/timerAlerts";
import { possible_allergen_line } from "../recipes/allergenRisk";
import { format_ingredient } from "../recipes/format";
import { scale_amount } from "../recipes/scale";
import { step_amounts_note } from "../recipes/stepAmounts";
import { focus_on } from "../ui/a11yFocus";
import { ActionButton } from "../ui/ActionButton";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { KitchenSheet } from "../ui/KitchenHeader";
import { pressed_style } from "../ui/pressed";
import { shape } from "../ui/shape";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useKeyboardHeight } from "../ui/useKeyboardHeight";

const leave_cooking = () => (router.canGoBack() ? router.back() : router.replace("/"));

export default function CookScreen() {
  const { current, user } = useApp();
  // `timer`: opened from that timer's alert. `missing`: an alert whose recipe isn't on this phone any more.
  const { servings, timer, missing } = useLocalSearchParams<{ servings?: string; timer?: string; missing?: string }>();
  const { colors } = useTheme();
  const kept = useKeptPlaces(AsyncStorage, user?.uid ?? "");
  if (missing)
    return (
      <NothingToCook
        title="This timer’s recipe isn’t here anymore"
        text="It was finished, removed, or belongs to another account. Open the recipe again to keep cooking."
      />
    );
  if (!current || current.status !== "ready") return <NothingToCook title="Cooking" text="Open a recipe to start cooking." />;
  // Only for the moment it takes to read the phone, right after Relish opens.
  if (!kept) return <View style={{ flex: 1, backgroundColor: colors.background }} testID="cook-waiting" />;
  const { recipe } = current;
  const key = session_key_of(current.kind, recipe, user?.uid);
  return (
    <PhotoBackdrop current={current}>
      <Cooking
        // Another timer's alert for the same recipe marks that timer.
        key={`${key}|${timer ?? ""}`}
        session_key={key}
        uid={user?.uid ?? ""}
        current={current}
        servings={Math.max(1, Math.min(50, Number(servings) || recipe.servings || 1))}
        tapped_timer={timer ? Number(timer) : null}
      />
    </PhotoBackdrop>
  );
}

function NothingToCook({ title, text }: { title: string; text: string }) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, padding: 20, paddingTop: insets.top + 20, gap: 12, backgroundColor: colors.background }}>
      <Text style={type.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={type.body}>{text}</Text>
      <ActionButton label="Close" on_press={leave_cooking} style={{ marginTop: 8 }} />
    </View>
  );
}

const VIEWS = [
  { key: "ingredients", label: "Ingredients", accessibility_label: "Ingredients" },
  { key: "directions", label: "Directions", accessibility_label: "Directions" },
] as const;
/** What a timer is called, aloud and on screen: "Simmer · 1 hr". */
const timer_label = ({ name, minutes }: CookTimer) => `${name} · ${timer_name(minutes)}`;
/** What stands between a running timer and an alert outside the app, and what to do about it. */
const ALERT_NOTES: Record<Exclude<AlertState, "ready">, { note: string; action: string }> = {
  off: { note: "Timers only buzz while this screen is open.", action: "Turn on alerts" },
  late: { note: "Outside Relish, timers may sound a few minutes late.", action: "Allow exact alarms" },
  failed: { note: "Your phone couldn’t set an alert, so keep this screen open.", action: "Try again" },
};
/** How much longer "5 more min" counts a timer that has ended. */
const MORE_MINUTES = 5;
const seconds_left = (timer: CookTimer, now: number) => Math.max(0, Math.ceil((timer.ends - now) / 1000));

function Cooking({
  session_key,
  uid,
  current,
  servings,
  tapped_timer,
}: {
  session_key: string;
  uid: string;
  current: ReadyRecipe;
  servings: number;
  /** The timer whose alert opened this screen. */
  tapped_timer: number | null;
}) {
  const { recipe } = current;
  // The phone stays awake for as long as this screen is open: hands are busy and often wet.
  useKeepAwake("cooking-mode");
  const { colors, type, scheme } = useTheme();
  const reduced = useReducedMotion();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard_height = useKeyboardHeight();
  const { steps, ingredients } = recipe;
  const screens = cook_screens(steps);
  const texts = screens.map(({ text }) => text);
  const { session, change, start_timer, renew_alerts, stop_timer, finish } = useCookSession(
    session_key,
    { uid, current, servings },
    AsyncStorage,
  );
  const { screen, checked, timers } = session;
  const here_now = screens[screen];
  const [sheet, set_sheet] = useState<"timer" | "finish" | null>(null);
  const [view, set_view] = useState<(typeof VIEWS)[number]["key"]>("directions");
  const [minutes, set_minutes] = useState("5");
  const [now, set_now] = useState(() => Date.now());
  const [alerts, set_alerts] = useState<AlertState>("ready");
  const [speech, set_speech] = useState<"off" | "on" | "failed">("off");
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  // Where each step is on the page, and whether the page still has to move to the one someone is on.
  const tops = useRef(new Map<number, number>());
  const moving = useRef<"at once" | "slide" | null>("at once");
  const show_step = useCallback(() => {
    const y = tops.current.get(screen);
    if (!moving.current || y === undefined) return;
    page.current?.scrollTo({ y, animated: moving.current === "slide" && !reduced });
  }, [screen, reduced]);
  // The step before loses its ingredients and this one gets its own, so the places are read again once that is drawn.
  useEffect(() => {
    const wait = setTimeout(show_step, 60);
    return () => clearTimeout(wait);
  }, [show_step]);
  const rung = useRef(new Set<string>());
  const timer_list = useRef<ComponentRef<typeof ScrollView>>(null);
  const tapped_card = useRef<ComponentRef<typeof View>>(null);
  const tapped_gone = tapped_timer !== null && !timers.some(({ id }) => id === tapped_timer);

  useEffect(() => {
    if (!timers.length) return;
    const tick = () => {
      const time = Date.now();
      set_now(time);
      for (const timer of timers) {
        // By its end as well: one that got 5 more minutes rings again.
        const ring = `${timer.id}|${timer.ends}`;
        if (timer.ends > time || rung.current.has(ring)) continue;
        rung.current.add(ring);
        Vibration.vibrate([0, 500, 300, 500, 300, 500]);
        AccessibilityInfo.announceForAccessibility(`Time's up. ${timer_label(timer)}.`);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timers]);

  // Alerts can be allowed or taken away in the phone's settings at any time, so this looks again on the way back.
  const any_timer = timers.length > 0;
  const check_alerts = useCallback(async () => {
    // Allowed after a timer started, or failed then, its alert was never set. Setting one again changes nothing.
    if ((await alert_state()) !== "off") await renew_alerts();
    return alert_state();
  }, [renew_alerts]);
  useEffect(() => {
    if (!any_timer) return;
    let here = true;
    const look = () => void check_alerts().then((state) => here && set_alerts(state));
    look();
    const back = AppState.addEventListener("change", (state) => state === "active" && look());
    return () => {
      here = false;
      back.remove();
    };
  }, [any_timer, check_alerts]);
  useEffect(() => () => void Speech.stop(), []);
  // Opened from an alert: a screen reader starts at that timer, as the outline does for the eye.
  useEffect(() => {
    if (tapped_timer === null) return;
    const wait = setTimeout(() => focus_on(tapped_card.current), 600);
    return () => clearTimeout(wait);
  }, [tapped_timer]);

  const factor = servings / (recipe.servings || 1);
  const amount_of = (index: number) => {
    const { amount, unit } = ingredients[index];
    return [scale_amount(amount, factor), unit].filter((part) => part.trim()).join(" ");
  };
  const directions = view === "directions";
  const last = screen >= screens.length - 1;
  const here = step_ingredients(texts, ingredients, recipe.title)[screen] ?? [];
  const shared = shared_ingredients(texts, ingredients, recipe.title);
  const times = step_timers(texts[screen] ?? "");
  const steps_note = step_amounts_note(texts.slice(screen, screen + 1), recipe.servings, servings);
  const may_contain = possible_allergen_line(recipe);
  const allergens = `Allergens: ${recipe.allergens.length ? recipe.allergens.join(", ") : "None listed"}. Check ingredient labels if allergies matter.`;
  // Whole minutes only: "0" or "0.5" would finish the moment it starts.
  const typed = Math.floor(Number(minutes));
  const typed_ok = typed >= 1 && typed <= 999;

  /** "Step 4 of 7 · part 2 of 3". */
  const place_text = (at: number) => {
    const { step, part, parts } = screens[at];
    return `Step ${step + 1} of ${steps.length}${parts > 1 ? ` · part ${part + 1} of ${parts}` : ""}`;
  };
  /** "Step 4", or "Step 4, part 2" of a long one. */
  const step_label = (at: number) => `Step ${screens[at].step + 1}${screens[at].parts > 1 ? `, part ${screens[at].part + 1}` : ""}`;
  const go = (to: number) => {
    if (!screens[to] || to === screen) return;
    change(() => ({ screen: to }));
    AccessibilityInfo.announceForAccessibility(`${place_text(to)}. ${texts[to]}`);
    moving.current = "slide";
    set_speech("off");
    void Speech.stop();
  };
  const listen = () => {
    void Speech.stop();
    if (speech === "on") return set_speech("off");
    set_speech("on");
    Speech.speak(spoken_text(texts[screen]), {
      language: "en-US",
      onDone: () => set_speech("off"),
      onError: () => set_speech("failed"),
    });
  };
  /** Starts a timer, or counts an ended one again, then looks whether the phone may sound its alert. */
  const run_timer = (length: number, name: string, id?: number) => {
    void start_timer(length, name, id).then(check_alerts).then(set_alerts);
    AccessibilityInfo.announceForAccessibility(`${name}, ${timer_name(length)} timer started`);
  };
  const step_name = `Step ${(here_now?.step ?? 0) + 1}`;
  const running = timers.filter((timer) => seconds_left(timer, now) > 0).length;
  const end_cooking = () => {
    set_sheet(null);
    finish();
    leave_cooking();
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.top}>
        {/* As wide as Close, so the name stays in the middle. */}
        <View style={{ width: 48 }} />
        <Text style={styles.name} accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.5}>
          {recipe.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close cooking"
          accessibilityHint="Keeps your step and timers"
          onPress={leave_cooking}
          style={({ pressed }) => [styles.round, pressed_style(pressed)]}
        >
          <Ionicons name="close" size={24} color={colors.text} accessible={false} />
        </Pressable>
      </View>
      {ingredients.length > 0 && (
        <View style={styles.views}>
          <SegmentedTabs
            items={VIEWS}
            selected_key={view}
            onSelect={(key) => set_view(key === "ingredients" ? "ingredients" : "directions")}
            accessibility_label="What to show"
          />
        </View>
      )}
      {directions && !!here_now && (
        <>
          <View style={styles.progress} accessible={false} importantForAccessibility="no-hide-descendants" testID="cook-progress">
            {steps.map((_, i) => (
              <View key={i} style={[styles.part, i <= here_now.step && { backgroundColor: colors.accentInk }]} />
            ))}
          </View>
          <View style={styles.tools}>
            <Text style={[type.muted, styles.count]} testID="cook-place">
              {place_text(screen)}
            </Text>
            <ActionButton
              variant="control"
              icon={speech === "on" ? "stop" : "volume-high-outline"}
              label={speech === "on" ? "Stop" : "Listen"}
              accessibility_label={speech === "on" ? "Stop reading" : "Listen"}
              hint={speech === "on" ? undefined : "Reads this step aloud"}
              on_press={listen}
            />
            <ActionButton
              variant="control"
              icon="timer-outline"
              label="Timer"
              accessibility_label={times.length ? "Set a different timer" : "Set a timer"}
              on_press={() => set_sheet("timer")}
            />
          </View>
        </>
      )}

      {!directions && (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.page} testID="cook-ingredients">
          <Text style={[type.muted, { marginBottom: 12 }]}>{`Serves ${servings}`}</Text>
          {ingredients.map((ingredient, index) => {
            const label = format_ingredient({ ...ingredient, amount: scale_amount(ingredient.amount, factor) });
            const on = checked.includes(index);
            return (
              <Pressable
                key={index}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={label}
                onPress={() => change((old) => ({ checked: on ? old.checked.filter((i) => i !== index) : [...old.checked, index] }))}
                style={({ pressed }) => [styles.check, pressed_style(pressed)]}
              >
                <Ionicons name={on ? "checkbox" : "square-outline"} size={26} color={on ? colors.text : colors.muted} accessible={false} />
                <Text style={[styles.item, { flex: 1 }, on && { textDecorationLine: "line-through", color: colors.muted }]}>{label}</Text>
              </Pressable>
            );
          })}
          {/* The same brand-dependent warning as the recipe screen and shared text (recipe.tsx, format.ts). */}
          <Text style={[type.muted, { marginTop: 12 }]}>{allergens}</Text>
          {!!may_contain && <Text style={type.muted}>{may_contain}</Text>}
        </ScrollView>
      )}
      {directions && (
        <View style={styles.stage}>
          <StepSwipe first={screen === 0} last={last} on_move={(by) => go(screen + by)}>
            <ScrollView
              ref={page}
              style={{ flex: 1 }}
              // Room under the last step, so it can come to the top as well.
              contentContainerStyle={[styles.page, { paddingBottom: Math.round(height * 0.4) }]}
              onScrollBeginDrag={() => {
                // Someone is reading ahead: the page stays where they put it until the step changes.
                moving.current = null;
              }}
              testID="cook-steps"
            >
              {!here_now && <Text style={styles.step}>No steps available.</Text>}
              {screens.map(({ text }, at) => (
                <View
                  key={at}
                  onLayout={(event) => {
                    tops.current.set(at, event.nativeEvent.layout.y);
                    if (at === screen) show_step();
                  }}
                >
                  {at === screen ? (
                    // "Step 2 of 6" is right above it.
                    <View style={styles.stepBox} testID="cook-current">
                      <Text style={styles.step} testID="cook-step">
                        {step_parts(text).map((part, i) =>
                          part.strong ? (
                            <Text key={i} style={{ fontWeight: "800" }}>
                              {/* "10 minutes" stays on one line. */}
                              {part.text.length > 12 ? part.text : part.text.replace(/ /g, "\u00a0")}
                            </Text>
                          ) : (
                            part.text
                          ),
                        )}
                      </Text>
                      {speech === "failed" && (
                        <Text style={[type.muted, { marginTop: 12 }]} accessibilityLiveRegion="polite">
                          Your phone couldn’t read this aloud. Check its text-to-speech settings.
                        </Text>
                      )}
                      {!!steps_note && <Text style={[type.muted, { marginTop: 12 }]}>{steps_note}</Text>}
                      {here.length > 0 && (
                        <View testID="cook-step-ingredients">
                          <Text style={[type.muted, styles.label]} accessibilityRole="header">
                            For this step
                          </Text>
                          <View style={styles.card}>
                            {here.map((index, i) => {
                              const { item } = ingredients[index];
                              const amount = amount_of(index);
                              // "1/4 cup" of the 2 1/4 cups is in the step's own words; the list only knows the recipe's total.
                              const total = amount && shared.has(index) ? `${amount} in the whole recipe` : "";
                              return (
                                <View
                                  key={index}
                                  accessible
                                  accessibilityLabel={total ? `${item}. ${total}` : `${amount} ${item}`.trim()}
                                  style={[styles.line, i > 0 && styles.divided]}
                                >
                                  {!!amount && !total && <Text style={styles.amount}>{amount}</Text>}
                                  <View style={styles.itemBox}>
                                    <Text style={styles.item}>{item}</Text>
                                    {!!total && <Text style={type.muted}>{total}</Text>}
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      )}
                      {times.map(({ minutes: length, name }) => (
                        <ActionButton
                          key={length}
                          variant="secondary"
                          icon="timer-outline"
                          label={`Start ${timer_name(length)} timer`}
                          on_press={() => run_timer(length, name ?? step_name)}
                          max_text={2}
                          style={{ marginTop: 16 }}
                        />
                      ))}
                      {/* The allergens are on the recipe's page too; here they open the recipe, before anything is cooked. */}
                      {screen === 0 && (
                        <>
                          <Text style={[type.muted, { marginTop: 20 }]}>{allergens}</Text>
                          {!!may_contain && <Text style={type.muted}>{may_contain}</Text>}
                        </>
                      )}
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${step_label(at)}. ${text}`}
                      accessibilityHint="Goes to this step"
                      onPress={() => go(at)}
                      style={({ pressed }) => [styles.stepBox, { opacity: OTHER_STEP[scheme] }, pressed_style(pressed)]}
                      testID="cook-other-step"
                    >
                      <Text style={styles.stepName}>{step_label(at)}</Text>
                      <Text style={styles.step}>{text}</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </ScrollView>
          </StepSwipe>
        </View>
      )}
      {tapped_gone && (
        <Text style={[type.muted, styles.gone]} accessibilityLiveRegion="polite">
          That timer was already stopped.
        </Text>
      )}

      {/* Soonest first. Many timers scroll in their own part, so the step and Back and Next always keep their room. */}
      {timers.length > 0 && (
        <ScrollView
          ref={timer_list}
          testID="cook-timers"
          style={[styles.timers, { maxHeight: Math.round(height * 0.3) }]}
          contentContainerStyle={styles.timerList}
        >
          {[...timers]
            .sort((a, b) => a.ends - b.ends)
            .map((timer) => {
              const left = seconds_left(timer, now);
              const label = timer_label(timer);
              const tapped = timer.id === tapped_timer;
              const box = {
                ref: tapped ? tapped_card : undefined,
                onLayout: tapped
                  ? (event: LayoutChangeEvent) => timer_list.current?.scrollTo({ y: event.nativeEvent.layout.y - 12, animated: false })
                  : undefined,
                testID: tapped ? "cook-timer-tapped" : "cook-timer",
              };
              return left ? (
                <View key={timer.id} {...box} style={[styles.running, tapped && styles.tapped]}>
                  {/* Read when someone moves to it. It isn't announced each second. */}
                  <View style={styles.runningText} accessible accessibilityLabel={`${label} timer, ${clock_text(left)} left`}>
                    <Text style={styles.clock}>{clock_text(left)}</Text>
                    <Text style={[type.muted, { flexShrink: 1 }]}>{label}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Stop ${label} timer`}
                    onPress={() => stop_timer(timer.id)}
                    style={({ pressed }) => [styles.stop, pressed_style(pressed)]}
                  >
                    <Text style={[type.body, styles.linkText]}>Stop</Text>
                  </Pressable>
                </View>
              ) : (
                <View key={timer.id} {...box} style={[styles.running, styles.ended, tapped && styles.tapped]}>
                  <View style={styles.endedText} accessible accessibilityLabel={`Time's up. ${label}`}>
                    <Text style={[styles.clock, styles.onBright]}>Time’s up</Text>
                    <Text style={[styles.endedLabel, styles.onBright]}>{label}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${MORE_MINUTES} more minutes for ${label}`}
                    onPress={() => run_timer(MORE_MINUTES, timer.name, timer.id)}
                    style={({ pressed }) => [styles.stop, pressed_style(pressed)]}
                  >
                    <Text style={[styles.endedLabel, styles.onBright, styles.linkText]}>{`${MORE_MINUTES} more min`}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Dismiss ${label} timer`}
                    onPress={() => stop_timer(timer.id)}
                    style={({ pressed }) => [styles.stop, pressed_style(pressed)]}
                  >
                    <Text style={[styles.endedLabel, styles.onBright, styles.linkText]}>Done</Text>
                  </Pressable>
                </View>
              );
            })}
          {alerts !== "ready" && timers.some((timer) => timer.ends > now) && (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={alerts === "failed" ? "" : "Opens your phone’s settings"}
              onPress={() => void fix_alerts(alerts).then(check_alerts).then(set_alerts)}
              style={({ pressed }) => [styles.note, pressed_style(pressed)]}
            >
              <Text style={type.muted}>
                {ALERT_NOTES[alerts].note} <Text style={styles.linkText}>{ALERT_NOTES[alerts].action}</Text>
              </Text>
            </Pressable>
          )}
        </ScrollView>
      )}

      {directions ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]} testID="cook-footer">
          <View style={styles.moves}>
            <ActionButton
              variant="secondary"
              icon="chevron-back"
              label="Previous"
              hint="Shows the step before. You can also swipe right."
              disabled={screen === 0}
              on_press={() => go(screen - 1)}
              style={styles.move}
            />
            <ActionButton
              icon={last ? "checkmark" : "chevron-forward"}
              icon_after
              label={last ? "Finish" : "Next"}
              hint={last ? "Ends cooking and goes back to the recipe" : "Shows the next step. You can also swipe left."}
              on_press={() => (last ? (running ? set_sheet("finish") : end_cooking()) : go(screen + 1))}
              style={styles.move}
            />
          </View>
        </View>
      ) : (
        <View style={{ height: insets.bottom }} />
      )}

      {sheet === "finish" && (
        <KitchenSheet
          title={running > 1 ? `${running} timers are still running` : "A timer is still running"}
          on_close={() => set_sheet(null)}
          footer={
            <View style={styles.choices}>
              <ActionButton label="Keep cooking" on_press={() => set_sheet(null)} max_text={2} />
              <ActionButton variant="secondary" label="Finish anyway" on_press={end_cooking} max_text={2} />
            </View>
          }
        >
          <Text style={type.body}>{running > 1 ? "Finishing stops them." : "Finishing stops it."}</Text>
        </KitchenSheet>
      )}
      {sheet === "timer" && (
        <KitchenSheet title="Set a timer" keyboard_height={keyboard_height} on_close={() => set_sheet(null)}>
          <View style={styles.minutes}>
            <TextInput
              accessibilityLabel="Timer minutes"
              autoFocus
              keyboardType="number-pad"
              value={minutes}
              onChangeText={set_minutes}
              maxLength={3}
              selectTextOnFocus
              style={styles.input}
            />
            <Text style={type.body}>minutes</Text>
          </View>
          <ActionButton
            label="Start timer"
            disabled={!typed_ok}
            style={{ marginTop: 12 }}
            max_text={2}
            on_press={() => {
              set_sheet(null);
              run_timer(typed, times[0]?.name ?? step_name);
            }}
          />
          <Text style={[type.muted, { marginTop: 12 }]}>
            It keeps counting if you leave this screen. With alerts allowed, your phone tells you when it is up.
          </Text>
        </KitchenSheet>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1 },
    top: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
    round: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
    name: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "700", textAlign: "center" },
    progress: { flexDirection: "row", gap: 4, paddingHorizontal: 20 },
    part: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.raised },
    views: { paddingHorizontal: 16, paddingBottom: 12 },
    tools: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 4,
    },
    count: { flexGrow: 1, flexShrink: 1, flexBasis: 120, fontWeight: "600" },
    // Keeps a step that is sliding in from drawing over the rest.
    stage: { flex: 1, overflow: "hidden" },
    page: { paddingHorizontal: 20, paddingTop: 8 },
    stepBox: { paddingBottom: 36 },
    stepName: { color: colors.muted, fontSize: 16, lineHeight: 24, fontWeight: "700", marginBottom: 4 },
    step: { color: colors.text, fontSize: 28, lineHeight: 38 },
    label: { fontWeight: "600", marginTop: 24, marginBottom: 8 },
    card: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 16 },
    line: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, paddingVertical: 12 },
    divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    amount: { color: colors.text, fontSize: 18, lineHeight: 26, fontWeight: "700", minWidth: 76 },
    item: { color: colors.text, fontSize: 18, lineHeight: 26 },
    itemBox: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
    linkText: { fontWeight: "600", textDecorationLine: "underline" },
    // Its own part under the step, with a line and room above the first card.
    timers: {
      flexGrow: 0,
      flexShrink: 0,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    timerList: { paddingTop: 12, paddingBottom: 4 },
    gone: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
    running: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: 16,
      marginBottom: 8,
      paddingLeft: 16,
      borderRadius: 16,
      backgroundColor: colors.raised,
    },
    runningText: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, paddingVertical: 8 },
    clock: { color: colors.text, fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
    // An ended timer is the one thing to act on, so it takes the brand color.
    ended: { backgroundColor: colors.accent, flexWrap: "wrap", columnGap: 0 },
    // The timer whose alert was tapped.
    tapped: { borderWidth: 2, borderColor: colors.text },
    endedText: { flexGrow: 1, flexShrink: 1, flexBasis: 120, paddingVertical: 8 },
    endedLabel: { fontSize: 16, lineHeight: 22 },
    onBright: { color: colors.accentText },
    note: { minHeight: 48, justifyContent: "center", paddingHorizontal: 20, paddingBottom: 8 },
    stop: { minWidth: 72, minHeight: 52, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
    footer: {
      paddingHorizontal: 16,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    moves: { flexDirection: "row", gap: 12 },
    move: { flex: 1 },
    choices: { gap: 12 },
    // Each ingredient is its own soft card, easy to find again and to hit with a busy hand.
    check: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      marginBottom: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: shape.action,
      backgroundColor: colors.surface,
    },
    minutes: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
    input: {
      minWidth: 88,
      minHeight: 56,
      paddingHorizontal: 16,
      borderRadius: shape.action,
      backgroundColor: colors.surface,
      color: colors.text,
      fontSize: 24,
    },
  });
