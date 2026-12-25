import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { buzz } from '../core/haptics';
import { springTo } from '../theme/motion';
import { useReduced, useTheme } from '../theme/ThemeContext';

type Props = {
  on: boolean;
  label: string;
  disabled?: boolean;
  flip: (on: boolean) => void;
};

const TRAVEL = 20;
const SLOP = 10;

const styles = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: 16, padding: 3, flexShrink: 0 },
  knob: { width: 26, height: 26, borderRadius: 13 },
});

export function Switch({ on, label, disabled, flip }: Props) {
  const t = useTheme();
  const reduced = useReduced();
  const at = useSharedValue(on ? 1 : 0);

  useEffect(() => {
    at.value = springTo(on ? 1 : 0, 'tab', reduced);
  }, [at, on, reduced]);

  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(Math.min(1, Math.max(0, at.value)), [0, 1], [t.borderStrong, t.accent]) }));
  const knob = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(Math.min(1, Math.max(0, at.value)), [0, 1], [t.light ? t.bg : t.text, t.accentInk]), transform: [{ translateX: interpolate(at.value, [0, 1], [0, TRAVEL]) }] }));
  const press = () => {
    buzz('tap');
    flip(!on);
  };
  return (
    <Pressable onPress={press} disabled={disabled} hitSlop={SLOP} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }}>
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}
