import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import type { ScanFailed, Scanned } from '../../../modules/octo-scanner';
import { ScannerView } from '../../../modules/octo-scanner';
import { buzz } from '../../core/haptics';
import { pop } from '../../core/nav';
import { springTo } from '../../theme/motion';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Button } from '../../ui/Button';
import { Round } from '../../ui/Round';
import { toast } from '../../ui/Toast';
import { pairWith, pasteLink } from './pair';

const WINDOW_MARGIN = 44;
const WINDOW_MAX = 270;
const WINDOW_HEIGHT_SHARE = 0.5;
const WINDOW_TOP_SHARE = 0.36;
const WINDOW_RADIUS = 32;
const ARM = 60;
const EDGE = 4;
const SCRIM = 'rgba(20, 20, 20, 0.62)';
const INK = '#ececec';
const MUTED = '#b4b4b4';
const WRONG_EVERY_MS = 3000;
const CLOSED = 0.9;

const Frame = Animated.createAnimatedComponent(View);
const Hole = Animated.createAnimatedComponent(Path);

export function scanWindow(width: number, height: number): { left: number; top: number; side: number } {
  const side = Math.min(width - 2 * WINDOW_MARGIN, WINDOW_MAX, height * WINDOW_HEIGHT_SHARE);
  return { left: (width - side) / 2, top: (height - side) * WINDOW_TOP_SHARE, side };
}

function roundedHole(left: number, top: number, side: number, radius: number): string {
  'worklet';
  const right = left + side;
  const bottom = top + side;
  return `M${left + radius} ${top} H${right - radius} A${radius} ${radius} 0 0 1 ${right} ${top + radius} V${bottom - radius} A${radius} ${radius} 0 0 1 ${right - radius} ${bottom} H${left + radius} A${radius} ${radius} 0 0 1 ${left} ${bottom - radius} V${top + radius} A${radius} ${radius} 0 0 1 ${left + radius} ${top} Z`;
}

function corners(side: number): string {
  const near = EDGE / 2;
  const far = side - near;
  const r = WINDOW_RADIUS;
  return [
    `M${near} ${ARM}V${near + r}A${r} ${r} 0 0 1 ${near + r} ${near}H${ARM}`,
    `M${far - ARM} ${near}H${far - r}A${r} ${r} 0 0 1 ${far} ${near + r}V${ARM}`,
    `M${far} ${far - ARM}V${far - r}A${r} ${r} 0 0 1 ${far - r} ${far}H${far - ARM}`,
    `M${ARM} ${far}H${near + r}A${r} ${r} 0 0 1 ${near} ${far - r}V${far - ARM}`,
  ].join('');
}

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: '#141414' },
    close: { position: 'absolute', left: 16 },
    words: { position: 'absolute', left: 32, right: 32, alignItems: 'center', gap: 6 },
    title: { ...sans(24, 700, 30), color: INK, textAlign: 'center' },
    text: { ...sans(17, 400, 24), color: MUTED, textAlign: 'center', maxWidth: 300 },
    foot: { position: 'absolute', left: 20, right: 20 },
    raised: { backgroundColor: t.light ? '#ffffff' : t.surfaceRaised },
  });

export function Scan({ replace }: { replace?: string }) {
  const t = useTheme();
  const s = useStyles(styles);
  const reduced = useReduced();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const open = useSharedValue(CLOSED);
  const wrongAt = useRef(0);
  const taken = useRef(false);

  useEffect(() => {
    open.value = springTo(1, 'page', reduced);
  }, [open, reduced]);

  const scanned = useCallback(
    (event: Scanned) => {
      if (taken.current) return;
      if (pairWith(event.nativeEvent.text, replace)) {
        taken.current = true;
        return;
      }
      if (Date.now() - wrongAt.current < WRONG_EVERY_MS) return;
      wrongAt.current = Date.now();
      buzz('error');
      toast('Use the one in Octo, in Settings, then Phone.', 'warn', { title: 'That is not an Octo code' });
    },
    [replace],
  );
  const failed = useCallback((event: ScanFailed) => {
    pop();
    if (event.nativeEvent.reason === 'denied') toast('Turn it on in the settings of the phone, or paste the link.', 'warn', { title: 'The camera is off for Octo' });
    else toast('Paste the link instead.', 'warn', { title: 'The camera did not open' });
  }, []);

  const { left, top, side } = scanWindow(size.width, size.height);
  const { width, height } = size;
  const hole = useAnimatedProps(() => {
    const now = side * open.value;
    const shift = (side - now) / 2;
    return { d: `M0 0 H${width} V${height} H0 Z ${roundedHole(left + shift, top + shift, now, WINDOW_RADIUS)}` };
  });
  const frame = useAnimatedStyle(() => ({ transform: [{ scale: open.value }] }));
  return (
    <View style={s.view} onLayout={event => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
      <ScannerView style={StyleSheet.absoluteFill} onScanned={scanned} onFailed={failed} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Hole animatedProps={hole} fill={SCRIM} fillRule="evenodd" />
      </Svg>
      <Frame style={[{ position: 'absolute', left, top, width: side, height: side }, frame]} pointerEvents="none">
        <Svg width={side} height={side}>
          <Path d={corners(side)} fill="none" stroke={t.accent} strokeWidth={EDGE} strokeLinecap="round" />
        </Svg>
      </Frame>
      <View style={[s.words, { top: top + side + 36 }]} pointerEvents="none">
        <Text style={s.title}>Point at the code</Text>
        <Text style={s.text}>On your computer: open Octo, then Settings, then Phone.</Text>
      </View>
      <View style={[s.close, { top: insets.top + 4 }]}>
        <Round icon="close" glyph={20} label="close the camera" style={s.raised} onPress={() => pop()} />
      </View>
      <View style={[s.foot, { bottom: insets.bottom + 26 }]}>
        <Button text="Paste a link instead" style={s.raised} onPress={() => pasteLink(replace)} />
      </View>
    </View>
  );
}
