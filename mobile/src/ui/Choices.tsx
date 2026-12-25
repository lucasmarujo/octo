import { useEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { buzz } from '../core/haptics';
import { springTo } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';

export type ChoiceItem<T> = {
  value: T;
  text: string;
};

type Props<T> = {
  items: ChoiceItem<T>[];
  value: T;
  label: string;
  onPick: (value: T) => void;
};

const PADDING = 4;

const styles = (t: Theme) =>
  StyleSheet.create({
    choices: { flexDirection: 'row', padding: PADDING, borderRadius: 26, backgroundColor: t.surface },
    item: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
    text: { ...sans(16, 600, 20), color: t.textMuted },
    textOn: { color: t.text },
    pill: { position: 'absolute', top: PADDING, left: PADDING, height: 44, borderRadius: 22, backgroundColor: t.surfaceRaised },
  });

export function Choices<T extends string | number>({ items, value, label, onPick }: Props<T>) {
  const s = useStyles(styles);
  const reduced = useReduced();
  const [width, setWidth] = useState(0);
  const at = Math.max(
    0,
    items.findIndex(item => item.value === value),
  );
  const share = width ? (width - PADDING * 2) / items.length : 0;
  const x = useSharedValue(at);

  useEffect(() => {
    x.value = springTo(at, 'tab', reduced);
  }, [x, at, reduced]);

  const pill = useAnimatedStyle(() => ({ width: share, transform: [{ translateX: x.value * share }] }));
  return (
    <View style={s.choices} accessibilityRole="radiogroup" accessibilityLabel={label} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
      {share ? <Animated.View style={[s.pill, pill]} /> : null}
      {items.map(item => (
        <Pressable
          key={item.value}
          style={s.item}
          accessibilityRole="radio"
          accessibilityLabel={item.text}
          accessibilityState={{ checked: item.value === value }}
          onPress={() => {
            if (item.value === value) return;
            buzz('pick');
            onPick(item.value);
          }}>
          <Text style={[s.text, item.value === value && s.textOn]} numberOfLines={1}>
            {item.text}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
