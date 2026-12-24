import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import app from '../../app.json';
import { devices, findDevice } from './devices';
import type { Links } from './links';
import { openBot, openDevice, openLimits } from './nav';
import { botTarget, flowTarget, latestMoves, movedTarget, planTarget, push, pushTarget, shown } from './push';

const CHANNEL_NAME = 'Agents';
export const QUIET_CHANNEL = 'quiet';
const QUIET_NAME = 'Quiet alerts';
export const REQUEST_CATEGORY = 'request';
export const REQUEST_ACTION = 'view';
const REQUEST_TITLE = 'View request';
const PUSH_RETRY_DELAYS = [1000, 3000];
const PUSH_PROJECT = app.expo.extra.eas.projectId;
let asked = false;
let registration: Promise<void> | null = null;

function open(links: Links, data: unknown): void {
  const moved = movedTarget(data);
  if (moved && findDevice(moved.device)) {
    links.follow(moved);
    openDevice(moved.device);
    return;
  }
  const target = pushTarget(data);
  if (target && findDevice(target.device)) {
    openDevice(target.device, target.agent);
    return;
  }
  const bot = botTarget(data);
  if (bot) {
    openBot(bot.device, bot.bot);
    return;
  }
  const flow = flowTarget(data);
  if (flow && findDevice(flow.device)) {
    openDevice(flow.device);
    return;
  }
  const plan = planTarget(data);
  if (plan) openLimits(plan.device);
}

async function followDelivered(links: Links): Promise<void> {
  try {
    const delivered = await Notifications.getPresentedNotificationsAsync();
    const found = latestMoves(delivered.map(note => ({ id: note.request.identifier, date: note.date, data: note.request.content.data })));
    for (const moved of found.moves) if (findDevice(moved.device)) links.follow(moved);
    await Promise.all(found.ids.map(id => Notifications.dismissNotificationAsync(id)));
  } catch {
    return;
  }
}

async function registerPush(ask: boolean): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(app.expo.extra.notifications.channel, {
        name: CHANNEL_NAME,
        importance: Notifications.AndroidImportance.HIGH,
      });
      await Notifications.setNotificationChannelAsync(QUIET_CHANNEL, {
        name: QUIET_NAME,
        importance: Notifications.AndroidImportance.LOW,
        sound: null,
        enableVibrate: false,
      });
    }
    await Notifications.setNotificationCategoryAsync(REQUEST_CATEGORY, [{ identifier: REQUEST_ACTION, buttonTitle: REQUEST_TITLE, options: { opensAppToForeground: true } }]);
    let status = await Notifications.getPermissionsAsync();
    if (!status.granted && ask && status.canAskAgain && !asked) {
      asked = true;
      status = await Notifications.requestPermissionsAsync();
    }
    if (!status.granted) {
      push.set({ known: true, token: null });
      return;
    }
    if (push.get().token) return;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const token = await Notifications.getExpoPushTokenAsync({ projectId: PUSH_PROJECT });
        push.set({ known: true, token: token.data });
        return;
      } catch {
        const delay = PUSH_RETRY_DELAYS[attempt];
        if (delay === undefined) throw new Error('Expo push registration failed');
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  } catch {
    console.warn('Octo could not register for system push notifications');
  }
}

export function syncPush(ask: boolean): Promise<void> {
  registration ??= registerPush(ask).finally(() => {
    registration = null;
  });
  return registration;
}

export function startNotifications(links: Links): void {
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const moved = movedTarget(notification.request.content.data);
      if (moved && findDevice(moved.device)) {
        links.follow(moved);
        const show = AppState.currentState !== 'active';
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
      }
      const { data } = notification.request.content;
      const target = pushTarget(data) || botTarget(data) || flowTarget(data) || planTarget(data);
      const phase = target ? links.of(target.device)?.store.get().phase || null : null;
      const show = shown(Boolean(target && findDevice(target.device)), AppState.currentState === 'active', phase);
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
  Notifications.addNotificationResponseReceivedListener(response => open(links, response.notification.request.content.data));
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    open(links, last.notification.request.content.data);
    Notifications.clearLastNotificationResponse();
  }
  followDelivered(links);
  if (devices.get().length > 0) syncPush(false);
  devices.subscribe(() => {
    if (devices.get().length > 0) syncPush(false);
  });
  AppState.addEventListener('change', state => {
    if (state !== 'active' || !devices.get().length) return;
    syncPush(false);
    followDelivered(links);
  });
}
