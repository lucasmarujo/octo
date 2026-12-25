import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import type { SharedValue } from 'react-native-reanimated';
import { useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function liftOf(keyboard: number, inset: number, open: number, rest: number): number {
  'worklet';
  return Math.max(Math.abs(keyboard), inset * (1 - open)) + rest;
}

export function useLift(rest = 0, floor?: number): SharedValue<number> {
  const insets = useSafeAreaInsets();
  const inset = floor ?? insets.bottom;
  const { height, progress } = useReanimatedKeyboardAnimation();
  return useDerivedValue(() => liftOf(height.value, inset, progress.value, rest), [inset, rest]);
}

export function useLiftStyle(rest = 0, floor?: number) {
  const lift = useLift(rest, floor);
  return useAnimatedStyle(() => ({ paddingBottom: lift.value }));
}
