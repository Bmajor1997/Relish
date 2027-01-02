// A cooking timer's alert from the phone: asked for once, set for the right time, and gone when the timer is.
import { beforeEach, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ Platform: { OS: "android" }, Linking: { openSettings: settings } }));
vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module);
const { ask, cancel, channel, dismiss, exact_settings, phone, reset_phone, schedule } = await import("./notificationsMock");
const { alert_state, clear_alert, fix_alerts, set_alert } = await import("../src/cook/timerAlerts");

let id = 0;
const simmer = () => ({ id: (id += 1), ends: Date.now() + 60000, title: "Simmer: time’s up", body: "Gumbo", recipe: "gumbo-place" });
beforeEach(() => {
  vi.clearAllMocks();
  reset_phone();
  phone.granted = false;
});

it("asks the first time only, with its channel ready, and sets the alert for the moment the timer ends", async () => {
  const timer = simmer();
  await set_alert(timer);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(channel.mock.invocationCallOrder[0]).toBeLessThan(ask.mock.invocationCallOrder[0]);
  expect(schedule).toHaveBeenCalledWith({
    identifier: `cook-timer-${timer.id}`,
    content: { title: "Simmer: time’s up", body: "Gumbo", sound: true, data: { recipe: "gumbo-place" } },
    trigger: { type: "date", date: timer.ends, channelId: "cooking-timers", delivery: "alarmClock" },
  });
  await set_alert(simmer());
  expect(ask).toHaveBeenCalledTimes(1);
});

it("sets nothing when alerts are refused, and doesn't ask again", async () => {
  phone.answer = false;
  await set_alert(simmer());
  phone.can_ask = false;
  await set_alert(simmer());
  expect(ask).toHaveBeenCalledTimes(1);
  expect(schedule).not.toHaveBeenCalled();
  expect(await alert_state()).toBe("off");
});

it("never leaves an alert for a timer stopped while the phone was asking or setting it", async () => {
  const asked = simmer();
  phone.on_ask = () => void clear_alert(asked.id);
  await set_alert(asked);
  expect(schedule).not.toHaveBeenCalled();
  const setting = simmer();
  schedule.mockImplementationOnce(async ({ identifier }) => {
    await clear_alert(setting.id);
    return identifier;
  });
  await set_alert(setting);
  expect(cancel).toHaveBeenLastCalledWith(`cook-timer-${setting.id}`);
  expect(cancel.mock.calls.filter(([name]) => name === `cook-timer-${setting.id}`)).toHaveLength(2);
});

it("takes a stopped timer's alert away, coming or showing, and a phone that fails never stops the timer", async () => {
  const timer = simmer();
  await set_alert(timer);
  await clear_alert(timer.id);
  expect(cancel).toHaveBeenCalledWith(`cook-timer-${timer.id}`);
  expect(dismiss).toHaveBeenCalledWith(`cook-timer-${timer.id}`);
  schedule.mockRejectedValueOnce(new Error("no service"));
  const unset = simmer();
  await expect(set_alert(unset)).resolves.toBeUndefined();
  // Allowed but not set is never called ready, until it is set or its timer is gone.
  expect(await alert_state()).toBe("failed");
  await set_alert(unset);
  expect(await alert_state()).toBe("ready");
  schedule.mockRejectedValueOnce(new Error("no service"));
  await set_alert(unset);
  await clear_alert(unset.id);
  expect(await alert_state()).toBe("ready");
});

it("knows what is missing, and opens the setting that fixes it", async () => {
  phone.granted = true;
  expect(await alert_state()).toBe("ready");
  phone.exact = false;
  expect(await alert_state()).toBe("late");
  await fix_alerts("late");
  expect(exact_settings).toHaveBeenCalledTimes(1);
  await fix_alerts("off");
  expect(settings).toHaveBeenCalledTimes(1);
});
