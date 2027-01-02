// A cooking timer's alert from the phone itself, so it is heard with Relish closed, in the background or on another
// screen. Made on this phone only: nothing is sent to a server, and no push token is asked for.
import {
  AndroidAudioUsage,
  AndroidImportance,
  IosAuthorizationStatus,
  type NotificationPermissionsStatus,
  type NotificationResponse,
  SchedulableTriggerInputTypes,
  addNotificationResponseReceivedListener,
  cancelScheduledNotificationAsync,
  clearLastNotificationResponse,
  dismissNotificationAsync,
  getExactAlarmPermissionsAsync,
  getLastNotificationResponse,
  getPermissionsAsync,
  requestExactAlarmPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "./phoneAlerts";
import { Linking, Platform } from "react-native";

const CHANNEL = "cooking-timers";
const ID_START = "cook-timer-";
const id_of = (timer: number) => `${ID_START}${timer}`;
/** "off": not allowed. "late": Android may hold them back. "failed": allowed, but the phone didn't set a running timer's. */
export type AlertState = "ready" | "off" | "late" | "failed";
/** `recipe` is the place_id of the recipe it belongs to, so a tap on it opens that one (keptPlaces.ts). */
export type TimerAlert = { id: number; ends: number; title: string; body: string; recipe: string };
/** A tapped alert. An alert set by an older Relish names no recipe. */
export type TimerTap = { timer: number; recipe: string | null };

// Without this, an alert that comes while Relish is open makes no sound.
setNotificationHandler({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- expo-notifications' own method name
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// When each timer's alert should come. A timer can be stopped or extended while the phone is still asking.
const wanted = new Map<number, number>();
// The ones the phone wouldn't set, though alerts are allowed.
const failed = new Set<number>();

const allowed = (status: NotificationPermissionsStatus) => status.granted || status.ios?.status === IosAuthorizationStatus.PROVISIONAL;

/** Whether the running timers' alerts will come, and on time. Never asks. */
export async function alert_state(): Promise<AlertState> {
  try {
    if (!allowed(await getPermissionsAsync())) return "off";
    if ([...failed].some((id) => (wanted.get(id) ?? 0) > Date.now())) return "failed";
    return (await getExactAlarmPermissionsAsync()).granted ? "ready" : "late";
  } catch {
    return "off";
  }
}

async function prepare(): Promise<boolean> {
  // Android asks for permission only once the app has a channel. The alarm volume is used, as for any kitchen timer.
  if (Platform.OS === "android")
    await setNotificationChannelAsync(CHANNEL, {
      name: "Cooking timers",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 500, 300, 500, 300, 500],
      audioAttributes: { usage: AndroidAudioUsage.ALARM },
    });
  const now = await getPermissionsAsync();
  return allowed(now) || (now.canAskAgain && allowed(await requestPermissionsAsync()));
}

/** Sets or moves a timer's alert, asking for permission the first time. The timer runs whatever the answer is. */
export async function set_alert({ id, ends, title, body, recipe }: TimerAlert): Promise<void> {
  wanted.set(id, ends);
  const still_wanted = () => wanted.get(id) === ends && ends > Date.now();
  try {
    if (!(await prepare()) || !still_wanted()) return;
    await scheduleNotificationAsync({
      identifier: id_of(id),
      content: { title, body, sound: true, data: { recipe } },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date: ends, channelId: CHANNEL, delivery: "alarmClock" },
    });
    failed.delete(id);
    // Stopped while the phone was setting it. One moved to another time has replaced it, or is about to.
    if (!wanted.has(id)) await cancelScheduledNotificationAsync(id_of(id));
  } catch {
    // The timer on the screen still runs, and the note under it says its alert isn't set (alert_state).
    failed.add(id);
  }
}

/** Takes a timer's alert away, whether it is still to come or already showing. */
export async function clear_alert(id: number): Promise<void> {
  wanted.delete(id);
  failed.delete(id);
  try {
    await cancelScheduledNotificationAsync(id_of(id));
    await dismissNotificationAsync(id_of(id));
  } catch {
    // Nothing was set, or the phone has already taken it away.
  }
}

/** The timer a tapped alert is for, or null for anything that isn't one of these alerts. */
function tap_of({ notification }: NotificationResponse): TimerTap | null {
  const { identifier, content } = notification.request;
  const timer = identifier.startsWith(ID_START) ? Number(identifier.slice(ID_START.length)) : NaN;
  if (!Number.isSafeInteger(timer)) return null;
  const recipe: unknown = content.data?.recipe;
  return { timer, recipe: typeof recipe === "string" ? recipe : null };
}

// A tap that opened Relish can be both kept by the phone and told to the listener. Each is answered once.
const answered = new Set<string>();

/** Calls back for each tapped timer alert: the one that opened Relish, then any while it runs. Returns how to stop. */
export function on_timer_tap(tell: (tap: TimerTap) => void): () => void {
  const answer = (response: NotificationResponse | null) => {
    const tap = response && tap_of(response);
    if (!tap) return;
    const key = `${tap.timer}|${response.notification.date}`;
    if (answered.has(key)) return;
    answered.add(key);
    forget_tap();
    tell(tap);
  };
  try {
    answer(getLastNotificationResponse());
    const listener = addNotificationResponseReceivedListener(answer);
    return () => listener.remove();
  } catch {
    // This phone can't say what was tapped. The alert still opens Relish.
    return () => undefined;
  }
}

/** Drops a tap the phone still keeps, so it isn't answered later. */
export function forget_tap(): void {
  try {
    clearLastNotificationResponse();
  } catch {
    // Nothing was kept.
  }
}

/** Opens the phone's setting for what `alert_state` says is missing. */
export async function fix_alerts(state: AlertState): Promise<void> {
  try {
    if (state === "late") await requestExactAlarmPermissionsAsync();
    else if (state === "off") await Linking.openSettings();
  } catch {
    // The phone has no such screen. The note stays, so nothing looks fixed when it isn't.
  }
}
