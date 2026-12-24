import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import type { AgentKind } from '../core/protocol';
import { CLOSE_MS, OUT, springTo, TURN_MS } from '../theme/motion';
import { useStyles } from '../theme/styles';
import { useReduced, useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { mono } from '../theme/type';
import { useActive } from './active';
import { ProviderMark } from './ProviderMark';

export type MarkState = 'working' | 'waiting' | 'done' | 'lost' | 'still';

type Props = {
  kind: AgentKind | string;
  state: MarkState;
  size?: number;
  on?: 'bg' | 'surface';
};

const SIZE = 40;
const VIEW = 40;
const RADIUS = 18.5;
const STROKE = 2.5;
const QUARTER = 0.25;
const LENGTH = 2 * Math.PI * RADIUS;
const DOT = 13;
const DOT_EDGE = 2.5;
const LEAVE_MS = 180;

const Arc = Animated.createAnimatedComponent(Circle);
const SPIN = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };

const styles = (t: Theme) =>
  StyleSheet.create({
    mark: { alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceRaised, flexShrink: 0 },
    dot: { position: 'absolute', right: -1, bottom: -1, width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: DOT_EDGE },
  });

export function SpinRing({ size, share, color, stroke = STROKE, turning }: { size: number; share?: number; color: string; stroke?: number; turning: boolean }) {
  const length = LENGTH * (share ?? QUARTER);
  return (
    <Animated.View style={[{ width: size, height: size }, { animationName: SPIN, animationDuration: TURN_MS, animationTimingFunction: 'linear', animationIterationCount: 'infinite', animationPlayState: turning ? 'running' : 'paused' }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${VIEW} ${VIEW}`}>
        <Circle cx={VIEW / 2} cy={VIEW / 2} r={RADIUS} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={[length, LENGTH]} />
      </Svg>
    </Animated.View>
  );
}

function Closing({ size }: { size: number }) {
  const t = useTheme();
  const share = useSharedValue(QUARTER);
  const shown = useSharedValue(1);

  useEffect(() => {
    share.value = withTiming(1, { duration: CLOSE_MS, easing: OUT });
    shown.value = withDelay(CLOSE_MS, withTiming(0, { duration: LEAVE_MS }));
  }, [share, shown]);

  const props = useAnimatedProps(() => ({ strokeDasharray: [LENGTH * share.value, LENGTH] }));
  const leave = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, leave]}>
      <Svg width={size} height={size} viewBox={`0 0 ${VIEW} ${VIEW}`}>
        <Arc cx={VIEW / 2} cy={VIEW / 2} r={RADIUS} fill="none" stroke={t.done} strokeWidth={STROKE} strokeLinecap="round" animatedProps={props} />
      </Svg>
    </Animated.View>
  );
}

export function AgentMark({ kind, state, size = SIZE, on = 'bg' }: Props) {
  const t = useTheme();
  const s = useStyles(styles);
  const active = useActive();
  const reduced = useReduced();
  const was = useRef(state);
  const closing = useRef(false);
  const dotted = state === 'waiting' || state === 'done' || state === 'lost';
  const dot = useSharedValue(dotted ? 1 : 0);

  if (was.current !== state) {
    closing.current = was.current === 'working' && state === 'done' && !reduced && active;
    was.current = state;
  }

  useEffect(() => {
    if (!dotted) {
      dot.value = springTo(0, 'press', reduced);
      return;
    }
    dot.value = closing.current ? withDelay(CLOSE_MS, springTo(1, 'press', reduced)) : springTo(1, 'press', reduced);
  }, [dot, dotted, state, reduced]);

  const grow = useAnimatedStyle(() => ({ transform: [{ scale: dot.value }] }));
  const color = { waiting: t.waiting, done: t.done, lost: t.lost, working: t.accent, still: t.textMuted }[state];
  const ratio = size / SIZE;
  const glyph = Math.round(size / 2);
  return (
    <View style={[s.mark, { width: size, height: size, borderRadius: size / 2 }]}>
      <ProviderMark kind={kind} size={glyph} style={[mono(Math.round(glyph * 0.72), 700, glyph), { color: t.text }]} />
      {state === 'working' ? (
        <View style={StyleSheet.absoluteFill}>
          <SpinRing size={size} color={t.accent} turning={active && !reduced} />
        </View>
      ) : null}
      {closing.current && state === 'done' ? <Closing size={size} /> : null}
      {dotted ? <Animated.View style={[s.dot, { backgroundColor: color, borderColor: on === 'bg' ? t.bg : t.surface }, ratio === 1 ? null : { width: DOT * ratio, height: DOT * ratio, borderRadius: (DOT * ratio) / 2 }, grow]} /> : null}
    </View>
  );
}
