import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Tone } from '../core/protocol';
import { Store, useStore } from '../core/store';
import { springTo } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced, useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';

export type ToastAction = {
  label: string;
  run: () => void;
};

export type ToastOptions = {
  title?: string;
  icon?: IconName;
  action?: ToastAction;
};

type Shown = ToastOptions & {
  id: number;
  text: string;
  tone: Tone;
  ms: number;
};

const TOAST_MS = 3500;
const TOAST_ERROR_MS = 6000;
const AWAY = -24;
const AWAY_SPEED = -400;
const LIFT = -90;
const RUBBER = 0.25;
const GLYPH = 22;
const ICONS: Record<Tone, IconName> = { warn: 'bell', success: 'check', error: 'close', info: 'spark' };
let shownCount = 0;

export const toasts = new Store<Shown | null>(null);

export function toast(text: string, tone: Tone = 'info', options: ToastOptions = {}): void {
  shownCount += 1;
  toasts.set({ ...options, id: shownCount, text, tone, ms: tone === 'error' ? TOAST_ERROR_MS : TOAST_MS });
}

export function hideToast(): void {
  toasts.set(null);
}

const styles = (t: Theme) =>
  StyleSheet.create({
    toast: { position: 'absolute', left: 12, right: 12 },
    body: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 24, backgroundColor: t.surfaceRaised, boxShadow: [t.shadow] },
    words: { flex: 1, minWidth: 0 },
    title: { ...sans(16, 600, 22), color: t.text },
    text: { ...sans(15, 400, 20), color: t.textMuted },
    action: { ...sans(16, 600, 22), color: t.accent },
  });

export function ToastHost() {
  const spec = useStore(toasts);
  const t = useTheme();
  const s = useStyles(styles);
  const reduced = useReduced();
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<Shown | null>(null);
  const enter = useSharedValue(0);
  const drag = useSharedValue(0);

  const clear = useCallback(() => {
    if (!toasts.get()) setShown(null);
  }, []);

  useEffect(() => {
    if (!spec) {
      enter.value = springTo(0, 'list', reduced, finished => {
        'worklet';
        if (finished) runOnJS(clear)();
      });
      return undefined;
    }
    setShown(spec);
    drag.value = 0;
    enter.value = springTo(1, 'list', reduced);
    const timer = setTimeout(() => {
      if (toasts.get() === spec) hideToast();
    }, spec.ms);
    return () => clearTimeout(timer);
  }, [spec, enter, drag, reduced, clear]);

  const pan = Gesture.Pan()
    .onUpdate(event => {
      drag.value = event.translationY < 0 ? event.translationY : event.translationY * RUBBER;
    })
    .onEnd(event => {
      if (event.translationY < AWAY || event.velocityY < AWAY_SPEED) runOnJS(hideToast)();
      else drag.value = springTo(0, 'list', reduced);
    });
  const motion = useAnimatedStyle(() => ({
    opacity: interpolate(enter.value, [0, 0.6], [0, 1], 'clamp'),
    transform: [{ translateY: (reduced ? 0 : interpolate(enter.value, [0, 1], [LIFT, 0])) + drag.value }],
  }));

  if (!shown) return null;
  const tint = { warn: t.waiting, success: t.done, error: t.lost, info: t.textMuted }[shown.tone];
  const action = shown.action;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[s.toast, { top: insets.top + 8 }, motion]}>
        <View style={s.body}>
          <Icon name={shown.icon || ICONS[shown.tone]} size={GLYPH} color={tint} />
          <View style={s.words}>
            <Text style={s.title}>{shown.title || shown.text}</Text>
            {shown.title ? <Text style={s.text}>{shown.text}</Text> : null}
          </View>
          {action ? (
            <Press
              label={action.label}
              slop={14}
              onPress={() => {
                hideToast();
                action.run();
              }}>
              <Text style={s.action}>{action.label}</Text>
            </Press>
          ) : null}
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
