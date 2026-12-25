import { useEffect, useRef, useState } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { EASE_OUT, OUT, SLOW_MS } from '../theme/motion';
import { useReduced } from '../theme/ThemeContext';

const FRAME_MS = 32;
const seen = new Set<string>();

function useFirst(id: string): boolean {
  const first = useRef<boolean | null>(null);
  if (first.current === null) {
    first.current = !seen.has(id);
    seen.add(id);
  }
  return first.current;
}

export function Count({ id, value, format, style }: { id: string; value: number; format: (value: number) => string; style?: StyleProp<TextStyle> }) {
  const reduced = useReduced();
  const first = useFirst(`count:${id}`);
  const [shown, setShown] = useState(first && !reduced ? 0 : value);
  const counted = useRef(!first || reduced);

  useEffect(() => {
    if (counted.current) {
      setShown(value);
      return undefined;
    }
    const began = Date.now();
    const timer = setInterval(() => {
      const progress = Math.min(1, (Date.now() - began) / SLOW_MS);
      setShown(value * EASE_OUT(progress));
      if (progress < 1) return;
      counted.current = true;
      setShown(value);
      clearInterval(timer);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [value]);

  return (
    <Text style={style} accessibilityLabel={format(value)}>
      {format(shown)}
    </Text>
  );
}

type BarProps = {
  id: string;
  share: number;
  color: string;
  track: string;
  height: number;
  radius: number;
  style?: StyleProp<ViewStyle>;
};

export function Bar({ id, share, color, track, height, radius, style }: BarProps) {
  const reduced = useReduced();
  const first = useFirst(`bar:${id}`);
  const kept = Math.min(1, Math.max(0, share));
  const at = useSharedValue(first && !reduced ? 0 : kept);

  useEffect(() => {
    at.value = reduced ? kept : withTiming(kept, { duration: SLOW_MS, easing: OUT });
  }, [at, kept, reduced]);

  const fill = useAnimatedStyle(() => ({ width: `${at.value * 100}%` }));
  return (
    <View style={[{ height, borderRadius: radius, backgroundColor: track, overflow: 'hidden' }, style]}>
      <Animated.View style={[{ height, borderRadius: radius, backgroundColor: color }, fill]} />
    </View>
  );
}

export function GrowBar({ id, height, color, style }: { id: string; height: number; color: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduced();
  const first = useFirst(`grow:${id}`);
  const at = useSharedValue(first && !reduced ? 0 : 1);

  useEffect(() => {
    at.value = reduced ? 1 : withTiming(1, { duration: SLOW_MS, easing: OUT });
  }, [at, reduced]);

  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: at.value }] }));
  return <Animated.View style={[growStyles.bar, { height, backgroundColor: color }, style, grow]} />;
}

const growStyles = StyleSheet.create({ bar: { borderRadius: 3, transformOrigin: 'bottom' } });
