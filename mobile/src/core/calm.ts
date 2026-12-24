import { AccessibilityInfo } from 'react-native';

import { settings } from './settings';
import { Store } from './store';

export const calm = new Store<boolean>(false);

export function watchCalm(): void {
  AccessibilityInfo.isReduceMotionEnabled().then(
    enabled => calm.set(enabled),
    () => {},
  );
  AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => calm.set(enabled));
}

export function reducedNow(): boolean {
  return calm.get() || settings.get().reduced;
}
