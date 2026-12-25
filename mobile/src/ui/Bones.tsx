import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { useMoving } from './active';

const WIDTHS: [title: number, line: number][] = [
  [150, 200],
  [110, 160],
  [170, 220],
  [130, 180],
];
const BREATH_MS = 1200;
const BREATH = { '0%': { opacity: 1 }, '50%': { opacity: 0.5 }, '100%': { opacity: 1 } };

const styles = (t: Theme) =>
  StyleSheet.create({
    bones: { gap: 4, paddingVertical: 10, paddingHorizontal: 20 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 72 },
    mark: { width: 40, height: 40, borderRadius: 20, backgroundColor: t.surfaceRaised },
    words: { gap: 8 },
    title: { height: 14, borderRadius: 7, backgroundColor: t.surfaceRaised },
    line: { height: 12, borderRadius: 6, backgroundColor: t.surface },
  });

export function Bones({ count = WIDTHS.length }: { count?: number }) {
  const s = useStyles(styles);
  const moving = useMoving();
  return (
    <Animated.View
      style={[s.bones, moving ? { animationName: BREATH, animationDuration: BREATH_MS, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' } : null]}
      accessibilityLabel="loading"
      accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, index) => {
        const [title, line] = WIDTHS[index % WIDTHS.length];
        return (
          <View key={index} style={s.row}>
            <View style={s.mark} />
            <View style={s.words}>
              <View style={[s.title, { width: title }]} />
              <View style={[s.line, { width: line }]} />
            </View>
          </View>
        );
      })}
    </Animated.View>
  );
}
