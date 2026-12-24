import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useContext, useEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { buzz } from '../core/haptics';
import { push } from '../core/nav';
import { springTo } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced, useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Icon, PulseContext, playPulse } from '../ui/Icon';
import { Press } from '../ui/Press';
import { BAR_GAP, BAR_HEIGHT, BottomContext } from './bar';
import type { TabItem } from './tabs';
import { NEW_LABEL, TABS } from './tabs';

const PADDING = 4;
const GLYPH = 22;
const PLUS = 28;

const styles = (t: Theme) =>
  StyleSheet.create({
    dock: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 10 },
    glass: { backgroundColor: t.light ? '#fffffff2' : '#2e2e2ff5', boxShadow: [{ offsetX: 0, offsetY: 10, blurRadius: 30, color: t.light ? '#00000026' : '#00000059' }, { offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 1, color: t.light ? '#0000000f' : '#ffffff1a', inset: true }] },
    bar: { flex: 1, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, padding: PADDING, flexDirection: 'row' },
    pill: { position: 'absolute', top: PADDING, left: PADDING, height: BAR_HEIGHT - PADDING * 2, borderRadius: 28, backgroundColor: t.light ? '#0000000d' : '#ffffff1f' },
    item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
    label: { ...sans(12, 600, 16), color: t.textMuted },
    labelOn: { color: t.text },
    badge: { position: 'absolute', top: 7, right: 18, width: 8, height: 8, borderRadius: 4, backgroundColor: t.waiting },
    plus: { width: BAR_HEIGHT, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, alignItems: 'center', justifyContent: 'center' },
  });

function Item({ item, on, badge, press }: { item: TabItem; on: boolean; badge: boolean; press: () => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  const reduced = useReduced();
  const pulse = useSharedValue(1);
  return (
    <Pressable
      style={s.item}
      onPressIn={() => playPulse(pulse, reduced)}
      onPress={press}
      accessibilityRole="tab"
      accessibilityLabel={badge ? `${item.title}, needs you` : item.title}
      accessibilityState={{ selected: on }}>
      <PulseContext.Provider value={pulse}>
        <Icon name={item.icon} size={GLYPH} color={on ? t.accent : t.textMuted} />
      </PulseContext.Provider>
      <Text style={[s.label, on && s.labelOn]} maxFontSizeMultiplier={1.2}>
        {item.title}
      </Text>
      {badge ? <View style={s.badge} /> : null}
    </Pressable>
  );
}

export function TabBar({ state, emitter, navigateToTab, waiting }: BottomTabBarProps & { waiting: boolean }) {
  const t = useTheme();
  const s = useStyles(styles);
  const reduced = useReduced();
  const bottom = useContext(BottomContext);
  const [width, setWidth] = useState(0);
  const current = state.routes[state.index].name;
  const at = Math.max(
    0,
    TABS.findIndex(item => item.route === current),
  );
  const share = width ? (width - PADDING * 2) / TABS.length : 0;
  const x = useSharedValue(at);

  useEffect(() => {
    x.value = springTo(at, 'tab', reduced);
  }, [x, at, reduced]);

  const pill = useAnimatedStyle(() => ({ width: share, transform: [{ translateX: x.value * share }] }));
  const press = (item: TabItem) => {
    const route = state.routes.find(entry => entry.name === item.route);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (item.route === current || event.defaultPrevented) return;
    buzz('pick');
    navigateToTab(route.key);
  };
  return (
    <View style={[s.dock, { bottom: bottom + BAR_GAP }]} pointerEvents="box-none">
      <View style={[s.bar, s.glass]} accessibilityRole="tablist" onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
        {share ? <Animated.View style={[s.pill, pill]} /> : null}
        {TABS.map(item => (
          <Item key={item.route} item={item} on={item.route === current} badge={waiting && item.tab === 'octo'} press={() => press(item)} />
        ))}
      </View>
      <Press style={[s.plus, s.glass]} label={NEW_LABEL} onPress={() => push({ name: 'task' })}>
        <Icon name="plus" size={PLUS} color={t.text} />
      </Press>
    </View>
  );
}
