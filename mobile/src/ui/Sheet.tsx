import React, { useCallback, useEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useKeyboardState, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import type { SharedValue } from 'react-native-reanimated';
import Animated, { interpolate, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Store, useStore } from '../core/store';
import { springTo } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans, tracking } from '../theme/type';

export type SheetSpec = {
  title: string;
  text?: string | null;
  lead?: React.ReactNode;
  foot?: React.ReactNode;
  content?: React.ReactNode;
};

type Shown = SheetSpec & { id: number };

const CLOSE_SHARE = 0.28;
const CLOSE_SPEED = 700;
const HEIGHT_SHARE = 0.86;
const SLOP = 8;
const REST = 14;
let opened = 0;

export const sheets = new Store<Shown | null>(null);

export function openSheet(spec: SheetSpec): void {
  opened += 1;
  Keyboard.dismiss();
  sheets.set({ ...spec, id: opened });
}

export function closeSheet(): void {
  sheets.set(null);
}

const styles = (t: Theme) =>
  StyleSheet.create({
    fill: { flex: 1, justifyContent: 'flex-end' },
    scrim: { ...StyleSheet.absoluteFill, backgroundColor: t.scrim },
    card: { borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: t.surface, paddingTop: 10, overflow: 'hidden' },
    under: { position: 'absolute', left: 0, right: 0, top: '100%', height: 400, backgroundColor: t.surface },
    grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.borderStrong },
    head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 16 },
    titles: { flex: 1, minWidth: 0, gap: 4 },
    title: { ...sans(24, 700, 30), ...tracking(24, -0.01), color: t.text },
    text: { ...sans(16, 400, 22), color: t.textMuted },
    scroll: { flexGrow: 0, flexShrink: 1 },
    body: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
    foot: { paddingHorizontal: 20, paddingTop: 14, gap: 10 },
  });

export function SheetHost({ depth }: { depth: SharedValue<number> }) {
  const spec = useStore(sheets);
  const s = useStyles(styles);
  const reduced = useReduced();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const typing = useKeyboardState(state => (state.isVisible ? state.height : 0));
  const [shown, setShown] = useState<Shown | null>(null);
  const height = useSharedValue(window.height);
  const open = useSharedValue(0);
  const drag = useSharedValue(0);
  const scrolled = useSharedValue(0);
  const held = useSharedValue(0);

  const clear = useCallback(() => {
    if (!sheets.get()) setShown(null);
  }, []);

  useEffect(() => {
    if (spec) {
      setShown(spec);
      scrolled.value = 0;
      drag.value = springTo(0, 'sheet', reduced);
      open.value = springTo(1, 'sheet', reduced);
      depth.value = springTo(1, 'sheet', reduced);
      return;
    }
    Keyboard.dismiss();
    depth.value = springTo(0, 'sheet', reduced);
    open.value = springTo(0, 'sheet', reduced, finished => {
      'worklet';
      if (finished) runOnJS(clear)();
    });
  }, [spec, open, drag, depth, scrolled, reduced, clear]);

  useEffect(() => {
    if (!spec) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSheet();
      return true;
    });
    return () => back.remove();
  }, [spec]);

  const native = Gesture.Native();
  const pan = Gesture.Pan()
    .activeOffsetY([-SLOP, SLOP])
    .failOffsetX([-SLOP * 2, SLOP * 2])
    .simultaneousWithExternalGesture(native)
    .onStart(event => {
      held.value = scrolled.value > 0 ? Number.MAX_SAFE_INTEGER : event.translationY;
    })
    .onUpdate(event => {
      if (scrolled.value > 0) {
        held.value = event.translationY;
        return;
      }
      if (held.value > event.translationY) held.value = event.translationY;
      drag.value = Math.max(0, event.translationY - held.value);
      depth.value = Math.max(0, 1 - drag.value / Math.max(1, height.value));
    })
    .onEnd(event => {
      const away = drag.value > height.value * CLOSE_SHARE || (drag.value > SLOP && event.velocityY > CLOSE_SPEED);
      if (away) {
        runOnJS(closeSheet)();
        return;
      }
      drag.value = springTo(0, 'sheet', reduced);
      depth.value = springTo(1, 'sheet', reduced);
    });

  const onScroll = useAnimatedScrollHandler(event => {
    scrolled.value = event.contentOffset.y;
  });
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(open.value - drag.value / Math.max(1, height.value), [0, 1], [0, 1], 'clamp') }));
  const card = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - open.value) * height.value + drag.value + keyboard.value }] }));

  if (!shown) return null;
  const room = Math.min(window.height * HEIGHT_SHARE, window.height - typing - insets.top - REST);
  const measure = (event: LayoutChangeEvent) => {
    height.value = event.nativeEvent.layout.height;
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={spec ? 'auto' : 'none'}>
      <Animated.View style={[s.scrim, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} accessibilityLabel="close" accessibilityRole="button" />
      </Animated.View>
      <View style={s.fill} pointerEvents="box-none">
        <GestureDetector gesture={pan}>
          <Animated.View style={card} onLayout={measure} accessibilityViewIsModal>
            <View style={[s.card, { maxHeight: room, paddingBottom: insets.bottom + REST }]}>
              <View style={s.grab} />
              <View key={shown.id} style={{ flexShrink: 1 }}>
                <View style={s.head}>
                  {shown.lead}
                  <View style={s.titles}>
                    <Text style={s.title} accessibilityRole="header">
                      {shown.title}
                    </Text>
                    {shown.text ? <Text style={s.text}>{shown.text}</Text> : null}
                  </View>
                </View>
                {shown.content ? (
                  <GestureDetector gesture={native}>
                    <Animated.ScrollView style={s.scroll} contentContainerStyle={s.body} onScroll={onScroll} scrollEventThrottle={16} bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                      {shown.content}
                    </Animated.ScrollView>
                  </GestureDetector>
                ) : null}
                {shown.foot ? <View style={s.foot}>{shown.foot}</View> : null}
              </View>
            </View>
            <View style={s.under} />
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}
