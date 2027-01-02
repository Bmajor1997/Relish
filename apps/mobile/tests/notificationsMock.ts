// The phone's alerts, as expo-notifications offers them, so tests run Relish's own timerAlerts.ts and read what the phone
// was asked to do. vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module)
import { vi } from "vitest";

export const phone = { granted: true, can_ask: true, exact: true, answer: true, on_ask: undefined as (() => void) | undefined };
export const ask = vi.fn(async () => {
  phone.on_ask?.();
  phone.granted = phone.answer;
  return { granted: phone.granted, canAskAgain: false };
});
export const schedule = vi.fn(async (request: { identifier: string; trigger: { date: number } }) => request.identifier);
export const cancel = vi.fn(async (_id: string) => undefined);
export const dismiss = vi.fn(async (_id: string) => undefined);
export const channel = vi.fn(async () => null);
/** What the phone keeps of the last tapped alert, and who is told of a new one. */
export const taps = { last: null as unknown, tell: null as ((response: unknown) => void) | null };
export const tapped = (identifier: string, data: Record<string, unknown> | null, date = 1) => ({
  actionIdentifier: "default",
  notification: { date, request: { identifier, content: { data } } },
});
export const exact_settings = vi.fn(async () => ({ granted: phone.exact }));

export function reset_phone(): void {
  Object.assign(phone, { granted: true, can_ask: true, exact: true, answer: true, on_ask: undefined });
  Object.assign(taps, { last: null, tell: null });
}
export const module = {
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: channel,
  getPermissionsAsync: vi.fn(async () => ({ granted: phone.granted, canAskAgain: phone.can_ask })),
  requestPermissionsAsync: ask,
  getExactAlarmPermissionsAsync: vi.fn(async () => ({ granted: phone.exact })),
  requestExactAlarmPermissionsAsync: exact_settings,
  scheduleNotificationAsync: schedule,
  cancelScheduledNotificationAsync: cancel,
  dismissNotificationAsync: dismiss,
  // eslint-disable-next-line @typescript-eslint/naming-convention -- expo-notifications' own method name
  getLastNotificationResponse: () => taps.last,
  // eslint-disable-next-line @typescript-eslint/naming-convention -- expo-notifications' own method name
  clearLastNotificationResponse: () => void (taps.last = null),
  // eslint-disable-next-line @typescript-eslint/naming-convention -- expo-notifications' own method name
  addNotificationResponseReceivedListener: (tell: (response: unknown) => void) => {
    taps.tell = tell;
    return { remove: () => void (taps.tell = null) };
  },
  AndroidImportance: { HIGH: 6 },
  AndroidAudioUsage: { ALARM: 4 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
};
