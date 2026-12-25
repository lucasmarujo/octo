import { Easing as Curve } from 'react-native';
import type { WithSpringConfig } from 'react-native-reanimated';
import { Easing, withSpring, withTiming } from 'react-native-reanimated';

export const FAST_MS = 160;
export const WORD_MS = 180;
export const SLOW_MS = 600;
export const REDUCED_MS = 120;
export const ICON_MS = 500;
export const TURN_MS = 1200;
export const CLOSE_MS = 320;
export const PRESSED_SCALE = 0.96;
export const SOFT_SCALE = 0.985;
export const PRESSED_OPACITY = 0.85;
export const EASE_OUT = Curve.bezier(0.22, 1, 0.36, 1);
export const OUT = Easing.bezier(0.22, 1, 0.36, 1);

export type SpringName = 'press' | 'tab' | 'list' | 'page' | 'sheet';

export const SPRINGS: Record<SpringName, WithSpringConfig> = {
  press: { duration: 180, dampingRatio: 0.7 },
  tab: { duration: 250, dampingRatio: 0.8 },
  list: { duration: 300, dampingRatio: 0.85 },
  page: { duration: 350, dampingRatio: 0.95 },
  sheet: { duration: 400, dampingRatio: 0.9 },
};

export function springTo(to: number, name: SpringName, reduced: boolean, done?: (finished?: boolean) => void): number {
  'worklet';
  return reduced ? withTiming(to, { duration: REDUCED_MS }, done) : withSpring(to, SPRINGS[name], done);
}

export function steps(count: number): (progress: number) => number {
  return progress => Math.min(count - 1, Math.floor(progress * count)) / (count - 1);
}

