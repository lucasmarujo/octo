import React from 'react';
import type { GestureResponderEvent, Insets, StyleProp, ViewStyle } from 'react-native';
import { Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import type { Buzz } from '../core/haptics';
import { buzz } from '../core/haptics';
import { PRESSED_OPACITY, PRESSED_SCALE, SOFT_SCALE, springTo } from '../theme/motion';
import { useReduced } from '../theme/ThemeContext';
import { playPulse, PulseContext } from './Icon';

type Props = {
  onPress?: (event: GestureResponderEvent) => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
  hint?: string;
  role?: 'button' | 'tab' | 'switch' | 'radio' | 'link';
  selected?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  soft?: boolean;
  feel?: Buzz | null;
  slop?: number | Insets;
  children?: React.ReactNode;
};

const Touchable = Animated.createAnimatedComponent(Pressable);

export function Press({ onPress, onLongPress, style, label, hint, role = 'button', selected, expanded, disabled, soft = false, feel = 'tap', slop, children }: Props) {
  const down = useSharedValue(0);
  const pulse = useSharedValue(1);
  const reduced = useReduced();
  const small = soft ? SOFT_SCALE : PRESSED_SCALE;

  const pressIn = () => {
    playPulse(pulse, reduced);
    down.value = springTo(1, 'press', reduced);
  };
  const pressOut = () => {
    down.value = springTo(0, 'press', reduced);
  };
  const press = (event: GestureResponderEvent) => {
    if (feel) buzz(feel);
    onPress?.(event);
  };
  const motion = useAnimatedStyle(() => ({
    opacity: 1 - (1 - PRESSED_OPACITY) * down.value,
    transform: [{ scale: reduced ? 1 : 1 - (1 - small) * down.value }],
  }));
  const state = role === 'switch' ? { checked: Boolean(selected), disabled } : { selected, disabled, expanded };

  return (
    <Touchable
      onPress={onPress ? press : undefined}
      onLongPress={onLongPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      disabled={disabled}
      hitSlop={slop}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={state}
      style={[style, motion]}>
      <PulseContext.Provider value={pulse}>{children}</PulseContext.Provider>
    </Touchable>
  );
}
