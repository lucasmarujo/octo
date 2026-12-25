import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent, TextStyle } from 'react-native';
import { PanResponder, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Run } from '../../core/protocol';
import { useStore } from '../../core/store';
import type { ScreenState, TermSize } from '../../core/workspace';
import { MIN_COLS, MIN_ROWS, TERM_FONT, TERM_LINE, TERM_MAX, TERM_MIN, TERM_PAD } from '../../core/workspace';
import { useHere } from '../../shell/Here';
import { mix } from '../../theme/color';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { TERM, termText } from '../../theme/type';
import { useMoving } from '../../ui/active';
import { Appear } from '../../ui/Appear';
import { Button } from '../../ui/Button';

const DEFAULT = -1;
const TRUECOLOR = 256;
const BOLD = 1;
const DIM = 2;
const ITALIC = 4;
const UNDERLINE = 8;
const INVERSE = 16;
const DIM_SHARE = 55;
const PROBE = 'MMMMMMMMMM';
const PROBE_FONT = 30;
const FALLBACK_RATIO = 0.6;
const FONT_STEP = 4;
const BLINK_MS = 1100;
const BLINK = { '0%': { opacity: 0.55 }, '50%': { opacity: 0 }, '100%': { opacity: 0 } };
const CURSOR_OPACITY = 0.55;
const DRAG_SLOP = 4;

function palette(t: Theme, index: number): string {
  if (index < 16) return t.ansi[index];
  if (index < 232) {
    const value = index - 16;
    const level = (step: number) => (step === 0 ? 0 : 55 + step * 40);
    return `rgb(${level(Math.floor(value / 36))},${level(Math.floor(value / 6) % 6)},${level(value % 6)})`;
  }
  const gray = 8 + (index - 232) * 10;
  return `rgb(${gray},${gray},${gray})`;
}

function colorOf(t: Theme, value: number): string {
  if (value >= TRUECOLOR) {
    const rgb = value - TRUECOLOR;
    return `rgb(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255})`;
  }
  return palette(t, value);
}

function runStyle(t: Theme, fg: number, bg: number, flags: number): TextStyle | null {
  if (fg === DEFAULT && bg === DEFAULT && !flags) return null;
  let front = fg === DEFAULT ? null : colorOf(t, fg);
  let back = bg === DEFAULT ? null : colorOf(t, bg);
  if (flags & INVERSE) [front, back] = [back || t.termBg, front || t.termFg];
  if (flags & DIM) {
    front = mix(front || t.termFg, DIM_SHARE);
    back = back ? mix(back, DIM_SHARE) : null;
  }
  return {
    ...(front ? { color: front } : null),
    ...(back ? { backgroundColor: back } : null),
    ...(flags & BOLD ? { fontWeight: '700' } : null),
    ...(flags & ITALIC ? { fontStyle: 'italic' } : null),
    ...(flags & UNDERLINE ? { textDecorationLine: 'underline' } : null),
  };
}

const Row = React.memo(function Row({ runs, font, theme }: { runs: Run[]; font: number; theme: Theme }) {
  const height = font * TERM_LINE;
  return (
    <Text numberOfLines={1} ellipsizeMode="clip" style={{ fontFamily: TERM, fontSize: font, lineHeight: height, height, color: theme.termFg, includeFontPadding: false }}>
      {runs.map(([text, fg, bg, flags], index) => {
        const style = runStyle(theme, fg, bg, flags);
        const shown = termText(text);
        return style ? (
          <Text key={index} style={style}>
            {shown}
          </Text>
        ) : (
          shown
        );
      })}
    </Text>
  );
});

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, minHeight: 0, backgroundColor: t.termBg, overflow: 'hidden' },
    hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
    screen: { flex: 1, minHeight: 0, overflow: 'hidden', marginHorizontal: 8 },
    rows: { paddingTop: TERM_PAD, paddingHorizontal: TERM_PAD },
    cursor: { position: 'absolute', top: 0, left: 0, backgroundColor: t.termFg },
    live: { position: 'absolute', right: 16, bottom: 12 },
    probe: { position: 'absolute', opacity: 0, width: 4000, flexDirection: 'row' },
  });

function lastLine(screen: ScreenState): number {
  for (let index = screen.rows.length - 1; index >= 0; index -= 1) {
    if (screen.rows[index].some(([text, , bg]) => text.trim() !== '' || bg !== DEFAULT)) return index;
  }
  return 0;
}

export function shiftFor(screen: ScreenState, line: number, height: number): number {
  const cursor = screen.cursor && !screen.scroll ? screen.cursor[0] : 0;
  const lowest = Math.max(lastLine(screen), cursor);
  return Math.max(0, Math.round(TERM_PAD + (lowest + 1) * line - height));
}

function Cursor({ screen, font, ratio, shift }: { screen: ScreenState; font: number; ratio: number; shift: number }) {
  const s = useStyles(styles);
  const moving = useMoving();
  if (!screen.cursor || screen.scroll) return null;
  const [row, col] = screen.cursor;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.cursor,
        { width: font * ratio, height: font * TERM_LINE, opacity: CURSOR_OPACITY, transform: [{ translateX: TERM_PAD + col * font * ratio }, { translateY: TERM_PAD + row * font * TERM_LINE - shift }] },
        moving ? { animationName: BLINK, animationDuration: BLINK_MS, animationIterationCount: 'infinite', animationTimingFunction: 'step-end' } : null,
      ]}
    />
  );
}

export function Terminal({ hidden = false }: { hidden?: boolean }) {
  const { workspace } = useHere();
  const t = useTheme();
  const s = useStyles(styles);
  const screen = useStore(workspace.screen);
  const [ratio, setRatio] = useState(FALLBACK_RATIO);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const tallest = useRef({ width: 0, height: 0 });
  const dragged = useRef(0);

  const measure = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox(current => (current && current.width === width && current.height === height ? current : { width, height }));
  };
  const probe = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0) setRatio(width / (PROBE.length * PROBE_FONT));
  };

  const size: TermSize | null = useMemo(() => {
    if (!box) return null;
    const width = box.width - TERM_PAD * 2;
    const height = box.height - TERM_PAD;
    if (width !== tallest.current.width) tallest.current = { width, height: 0 };
    tallest.current.height = Math.max(tallest.current.height, height);
    return {
      rows: Math.max(MIN_ROWS, Math.floor(tallest.current.height / (TERM_FONT * TERM_LINE))),
      cols: Math.max(MIN_COLS, Math.floor(width / (TERM_FONT * ratio))),
    };
  }, [box, ratio]);

  useEffect(() => {
    if (size) workspace.fit(size);
  }, [workspace, size]);

  const font = useMemo(() => {
    if (!screen || !box) return TERM_FONT;
    const fit = (box.width - TERM_PAD * 2) / (screen.cols * ratio);
    return Math.max(TERM_MIN, Math.min(TERM_MAX, Math.floor(fit * FONT_STEP) / FONT_STEP));
  }, [screen, box, ratio]);

  const line = font * TERM_LINE;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dy) > DRAG_SLOP && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          dragged.current = 0;
        },
        onPanResponderMove: (_, gesture) => {
          const lines = Math.trunc((gesture.dy - dragged.current) / line);
          if (!lines) return;
          dragged.current += lines * line;
          workspace.scroll(lines);
        },
      }),
    [workspace, line],
  );

  const shift = screen && box ? shiftFor(screen, line, box.height) : 0;
  const wide = screen ? Math.ceil(screen.cols * font * ratio) + TERM_PAD * 2 : 0;

  return (
    <View style={[s.view, hidden && s.hidden]} pointerEvents={hidden ? 'none' : 'auto'} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>
      <View style={s.probe} pointerEvents="none">
        <Text onLayout={probe} style={{ fontFamily: TERM, fontSize: PROBE_FONT, includeFontPadding: false }}>
          {PROBE}
        </Text>
      </View>
      <View style={s.screen} onLayout={measure} accessibilityLabel="agent terminal" {...responder.panHandlers}>
        {screen ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} bounces={false} contentContainerStyle={{ minWidth: '100%' }}>
            <View style={[s.rows, { width: wide, minWidth: '100%', transform: [{ translateY: -shift }] }]}>
              {screen.rows.map((runs, index) => (
                <Row key={index} runs={runs} font={font} theme={t} />
              ))}
            </View>
            <Cursor screen={screen} font={font} ratio={ratio} shift={shift} />
          </ScrollView>
        ) : null}
      </View>
      {screen && screen.scroll !== 0 ? (
        <Appear style={s.live}>
          <Button size="small" kind="primary" text="Back to now" onPress={() => workspace.live()} />
        </Appear>
      ) : null}
    </View>
  );
}
