import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import app from '../app.json';
import { QUIET_CHANNEL, REQUEST_ACTION, REQUEST_CATEGORY, syncPush } from '../src/core/notifications';
import { push } from '../src/core/push';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4, LOW: 2 },
  setNotificationChannelAsync: jest.fn(),
  setNotificationCategoryAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));

const permissions = jest.mocked(Notifications.getPermissionsAsync);
const expoToken = jest.mocked(Notifications.getExpoPushTokenAsync);
const token = { type: 'expo', data: 'ExponentPushToken[phone]' } as const;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  push.set({ known: false, token: null });
  permissions.mockResolvedValue({ granted: true } as Notifications.NotificationPermissionsStatus);
});

afterEach(() => {
  jest.useRealTimers();
});

it('registers with Expo after a temporary network failure and shares the registration in progress', async () => {
  expoToken.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(token);
  const registrations = Promise.all([syncPush(false), syncPush(false)]);
  await jest.runAllTimersAsync();
  await registrations;
  expect(expoToken).toHaveBeenCalledTimes(2);
  expect(expoToken).toHaveBeenLastCalledWith({ projectId: app.expo.extra.eas.projectId });
  expect(push.get()).toEqual({ known: true, token: token.data });
});

it('clears the registration when system notifications are turned off', async () => {
  push.set({ known: true, token: token.data });
  permissions.mockResolvedValue({ granted: false } as Notifications.NotificationPermissionsStatus);
  await syncPush(false);
  expect(expoToken).not.toHaveBeenCalled();
  expect(push.get()).toEqual({ known: true, token: null });
});

it('offers to open the request from a notification, which never answers it, and keeps a silent channel for quiet alerts', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  expoToken.mockResolvedValue(token);
  await syncPush(false);
  expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(REQUEST_CATEGORY, [{ identifier: REQUEST_ACTION, buttonTitle: 'View request', options: { opensAppToForeground: true } }]);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(QUIET_CHANNEL, expect.objectContaining({ importance: Notifications.AndroidImportance.LOW, sound: null, enableVibrate: false }));
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(app.expo.extra.notifications.channel, expect.objectContaining({ importance: Notifications.AndroidImportance.HIGH }));
});
