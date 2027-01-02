// The parts of expo-notifications that set an alert on this phone, and nothing else. Its main entry also starts code for
// push messages when Relish opens: it looks up a push registration that Relish never makes, and fails on an iPhone build
// without Apple's keychain rights. tests/phoneAlerts.test.ts checks that none of that is loaded.
export { cancelScheduledNotificationAsync } from "expo-notifications/build/cancelScheduledNotificationAsync";
export { dismissNotificationAsync } from "expo-notifications/build/dismissNotificationAsync";
export { AndroidAudioUsage, AndroidImportance } from "expo-notifications/build/NotificationChannelManager.types";
export {
  getExactAlarmPermissionsAsync,
  getPermissionsAsync,
  requestExactAlarmPermissionsAsync,
  requestPermissionsAsync,
} from "expo-notifications/build/NotificationPermissions";
export { IosAuthorizationStatus, type NotificationPermissionsStatus } from "expo-notifications/build/NotificationPermissions.types";
export { type NotificationResponse, SchedulableTriggerInputTypes } from "expo-notifications/build/Notifications.types";
export { setNotificationHandler } from "expo-notifications/build/NotificationsHandler";
export {
  addNotificationResponseReceivedListener,
  clearLastNotificationResponse,
  getLastNotificationResponse,
} from "expo-notifications/build/NotificationsEmitter";
export { scheduleNotificationAsync } from "expo-notifications/build/scheduleNotificationAsync";
export { setNotificationChannelAsync } from "expo-notifications/build/setNotificationChannelAsync";
