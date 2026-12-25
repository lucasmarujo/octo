import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import type { Page } from '../core/nav';
import { asksToLeave, closePage, nav, pop, rises } from '../core/nav';
import { useSelect } from '../core/store';
import { FAST_MS, SPRINGS, springTo } from '../theme/motion';
import { useReduced, useTheme } from '../theme/ThemeContext';
import { ActiveContext } from '../ui/active';
import type { Layer } from './layers';
import { depthOf, layered, without } from './layers';

type Props = {
  render: (page: Page) => React.ReactNode;
  onBusy: (busy: boolean) => void;
};

type SheetProps = {
  layer: Layer;
  depth: number;
  covered: boolean;
  gone: (key: number) => void;
  children: React.ReactNode;
};

const EDGE = 28;
const START = 12;
const FAIL = 18;
const POP_SHARE = 0.35;
const POP_SPEED = 500;
const FROM_SCALE = 0.88;
const RADIUS = 36;
const SHOWN_AT = 0.35;
const DEAD_MS = 260;

function hideKeyboard(): void {
  Keyboard.dismiss();
}

export function shouldPop(moved: number, speed: number, width: number): boolean {
  'worklet';
  return moved > width * POP_SHARE || (speed > POP_SPEED && moved > START);
}

function Sheet({ layer, depth, covered, gone, children }: SheetProps) {
  const t = useTheme();
  const reduced = useReduced();
  const { width, height } = useWindowDimensions();
  const rising = rises(layer.page);
  const from = layer.from;
  const open = useSharedValue(0);
  const drag = useSharedValue(0);
  const swiped = useRef(false);
  const { key, leaving } = layer;
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!leaving) {
      open.value = springTo(1, 'page', reduced);
      const timer = setTimeout(() => setSettled(true), DEAD_MS);
      return () => clearTimeout(timer);
    }
    if (swiped.current) {
      gone(key);
      return undefined;
    }
    open.value = withTiming(0, { duration: reduced ? FAST_MS / 2 : FAST_MS + 60 }, () => {
      runOnJS(gone)(key);
    });
    return undefined;
  }, [leaving, key, gone, open, reduced]);

  const swipe = useCallback(() => {
    swiped.current = true;
    closePage(key);
  }, [key]);

  const pan = Gesture.Pan()
    .enabled(!leaving && depth === 0 && !asksToLeave(layer.page))
    .hitSlop({ left: 0, width: EDGE })
    .activeOffsetX(START)
    .failOffsetY([-FAIL, FAIL])
    .onStart(() => {
      runOnJS(hideKeyboard)();
    })
    .onUpdate(event => {
      drag.value = Math.max(0, event.translationX);
    })
    .onEnd(event => {
      if (shouldPop(event.translationX, event.velocityX, width)) {
        drag.value = withSpring(width, { ...SPRINGS.page, velocity: event.velocityX }, () => {
          runOnJS(swipe)();
        });
        return;
      }
      drag.value = springTo(0, 'page', reduced);
    });

  const centre = from ? from.y + from.height / 2 - height / 2 : height * 0.04;
  const motion = useAnimatedStyle(() => {
    const at = open.value;
    if (reduced) return { opacity: at, borderRadius: 0, transform: [{ translateX: drag.value }, { translateY: 0 }, { scale: 1 }] };
    if (rising) return { opacity: 1, borderRadius: interpolate(at, [0.9, 1], [RADIUS, 0], 'clamp'), transform: [{ translateX: drag.value }, { translateY: (1 - at) * height }, { scale: 1 }] };
    return {
      opacity: interpolate(at, [0, SHOWN_AT], [0, 1], 'clamp'),
      borderRadius: Math.max(interpolate(at, [0, 1], [RADIUS, 0], 'clamp'), interpolate(drag.value, [0, EDGE], [0, RADIUS], 'clamp')),
      transform: [{ translateX: drag.value }, { translateY: (1 - at) * centre }, { scale: FROM_SCALE + (1 - FROM_SCALE) * at }],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, overflow: 'hidden' }, motion, covered && settled ? styles.hidden : null]}
        pointerEvents={leaving || covered ? 'none' : 'auto'}
        accessibilityElementsHidden={leaving || depth > 0}
        importantForAccessibility={leaving || depth > 0 ? 'no-hide-descendants' : 'auto'}
        accessibilityViewIsModal={depth === 0 && !leaving}>
        <ActiveContext.Provider value={!leaving && depth === 0}>{children}</ActiveContext.Provider>
      </Animated.View>
    </GestureDetector>
  );
}

const Rendered = React.memo(function Rendered({ page, render }: { page: Page; render: Props['render'] }) {
  return <>{render(page)}</>;
});

export function Pages({ render, onBusy }: Props) {
  const pages = useSelect(nav, state => state.pages);
  const [layers, setLayers] = useState<Layer[]>(() => layered([], pages));
  const shown = layered(layers, pages);
  if (shown !== layers) setLayers(shown);
  const some = pages.length > 0;

  useEffect(() => {
    onBusy(some);
  }, [some, onBusy]);

  useEffect(() => {
    if (!some) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', pop);
    return () => back.remove();
  }, [some]);

  const gone = useCallback((key: number) => setLayers(current => without(current, key)), []);
  if (!shown.length) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {shown.map(layer => {
        const depth = depthOf(shown, layer.key);
        return (
          <Sheet key={layer.key} layer={layer} depth={depth} covered={depth > 1} gone={gone}>
            <Rendered page={layer.page} render={render} />
          </Sheet>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { display: 'none' } });
