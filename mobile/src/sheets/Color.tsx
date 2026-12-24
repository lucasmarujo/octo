import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { StyleSheet, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { ACCENT_DEFAULT, HUE_MAX, hueOf, normalizeHex, withHue } from '../core/accent';
import { changeSettings, settings } from '../core/settings';
import { useSelect } from '../core/store';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Button } from '../ui/Button';
import { closeSheet, openSheet } from '../ui/Sheet';

const HUES = ['#ff5a5a', '#f0d65a', '#7ce38b', '#35fddc', '#5aa9ff', '#8b7bff', '#f472b6', '#ff5a5a'] as const;
const THUMB = 32;
const HEX_LENGTH = 7;
const KEY_STEP = 12;

const styles = (t: Theme) =>
  StyleSheet.create({
    slider: { height: 48, justifyContent: 'center' },
    track: { height: 16, borderRadius: 8, backgroundImage: `linear-gradient(90deg, ${HUES.join(', ')})` },
    thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3, borderColor: t.text },
    hex: { ...sans(17, 500, 22), color: t.text, height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: t.borderStrong, paddingHorizontal: 20, textAlign: 'center' },
  });

export function hueAt(x: number, width: number): number {
  if (width <= 0) return 0;
  return Math.round((Math.min(width, Math.max(0, x)) / width) * HUE_MAX) % HUE_MAX;
}

function pick(hex: string): void {
  changeSettings({ accent: hex === ACCENT_DEFAULT ? null : hex });
}

function Body() {
  const t = useTheme();
  const s = useStyles(styles);
  const chosen = useSelect(settings, state => state.accent) || t.accent;
  const [draft, setDraft] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const slide = (x: number) => {
    setDraft(null);
    pick(withHue(chosen, hueAt(x, width)));
  };
  const pan = Gesture.Pan()
    .minDistance(0)
    .runOnJS(true)
    .onBegin(event => slide(event.x))
    .onUpdate(event => slide(event.x));
  const type = (text: string) => {
    setDraft(text);
    const hex = normalizeHex(text);
    if (hex && text.trim().length >= HEX_LENGTH - 1) pick(hex);
  };
  const at = Math.min(Math.max(0, width - THUMB), Math.max(0, (hueOf(chosen) / HUE_MAX) * width - THUMB / 2));
  const step = (by: number) => pick(withHue(chosen, (hueOf(chosen) + by + HUE_MAX) % HUE_MAX));
  return (
    <>
      <GestureDetector gesture={pan}>
        <View
          style={s.slider}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Color"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={event => step(event.nativeEvent.actionName === 'increment' ? KEY_STEP : -KEY_STEP)}
          onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
          <View style={s.track} />
          <View style={[s.thumb, { left: at, backgroundColor: chosen }]} />
        </View>
      </GestureDetector>
      <TextInput style={s.hex} value={draft ?? chosen.toUpperCase()} onChangeText={type} onBlur={() => setDraft(null)} maxLength={HEX_LENGTH} autoCapitalize="characters" autoCorrect={false} spellCheck={false} accessibilityLabel="Color code" />
    </>
  );
}

function Foot() {
  const own = useSelect(settings, state => state.accent !== null);
  return (
    <>
      <Button kind="primary" text="Done" onPress={closeSheet} />
      {own ? <Button text="Back to the color of Octo" onPress={() => pick(ACCENT_DEFAULT)} /> : null}
    </>
  );
}

export function openColor(): void {
  openSheet({ title: 'Your own color', text: 'Slide to choose, or type the code of a color.', content: <Body />, foot: <Foot /> });
}
