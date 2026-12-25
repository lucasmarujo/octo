import * as Haptics from 'expo-haptics';

import { settings } from './settings';

export type Buzz = 'tap' | 'done' | 'needs' | 'arm' | 'pick' | 'error';

const PLAY: Record<Buzz, () => Promise<void>> = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  pick: () => Haptics.selectionAsync(),
  done: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  needs: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  arm: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
};
const LIGHT: Buzz[] = ['tap', 'pick'];
export const QUIET_MS = 90;
let last = 0;

export function buzz(kind: Buzz): void {
  if (!settings.get().haptics) return;
  const now = Date.now();
  if (LIGHT.includes(kind) && now - last < QUIET_MS) return;
  last = now;
  PLAY[kind]().catch(() => {});
}
