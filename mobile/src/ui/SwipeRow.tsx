import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { buzz } from '../core/haptics';
import { FAST_MS, springTo } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { lostInk } from './Button';

type Props = {
  action: string;
  run: () => void;
  enabled?: boolean;
  background: string;
  children: React.ReactNode;
};

const START = 14;
const FAIL = 12;
const ARMED = 110;
const AWAY = 500;
const RUBBER = 0.2;

const styles = (t: Theme) =>
  StyleSheet.create({
    under: { ...StyleSheet.absoluteFill, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 20, backgroundColor: t.lost },
    text: { ...sans(16, 600, 20), color: lostInk(t) },
  });

export function SwipeRow({ action, run, enabled = true, background, children }: Props) {
  const s = useStyles(styles);
  const reduced = useReduced();
  const x = useSharedValue(0);
  const armed = useSharedValue(false);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX([-START, 1000])
    .failOffsetY([-FAIL, FAIL])
    .onUpdate(event => {
      const moved = Math.min(0, event.translationX + START);
      x.value = moved < -ARMED ? -ARMED + (moved + ARMED) * RUBBER * 2 : moved;
      const now = moved < -ARMED;
      if (now !== armed.value) {
        armed.value = now;
        if (now) runOnJS(buzz)('arm');
      }
    })
    .onEnd(() => {
      if (!armed.value) {
        x.value = springTo(0, 'list', reduced);
        return;
      }
      armed.value = false;
      x.value = withTiming(-AWAY, { duration: FAST_MS }, () => {
        runOnJS(run)();
        x.value = 0;
      });
    });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const under = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-ARMED, -10, 0], [1, 0.6, 0], 'clamp') }));
  return (
    <GestureDetector gesture={pan}>
      <View accessibilityActions={enabled ? [{ name: 'delete', label: action }] : undefined} onAccessibilityAction={() => run()}>
        <Animated.View style={[s.under, under]} pointerEvents="none">
          <Text style={s.text}>{action}</Text>
        </Animated.View>
        <Animated.View style={[{ backgroundColor: background }, move]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
