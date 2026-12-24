import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native';

import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';

type Props = {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  glyph?: number;
  stroke?: number;
  tone?: 'raised' | 'accent' | 'bare' | 'text';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

const SIZE = 44;
const GLYPH = 22;

const styles = (t: Theme) =>
  StyleSheet.create({
    round: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    raised: { backgroundColor: t.surfaceRaised },
    accent: { backgroundColor: t.accent },
    text: { backgroundColor: t.text },
    bare: {},
  });

export function Round({ icon, label, onPress, size = SIZE, glyph = GLYPH, stroke, tone = 'raised', disabled, style }: Props) {
  const t = useTheme();
  const s = useStyles(styles);
  const ink = { raised: t.text, accent: t.accentInk, bare: t.textMuted, text: t.bg }[tone];
  return (
    <Press onPress={onPress} label={label} disabled={disabled} style={[s.round, { width: size, height: size, borderRadius: size / 2 }, s[tone], style]}>
      <Icon name={icon} size={glyph} color={ink} stroke={stroke ?? (icon === 'dots' ? 3 : 2)} />
    </Press>
  );
}
