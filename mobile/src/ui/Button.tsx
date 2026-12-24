import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text } from 'react-native';

import { mix } from '../theme/color';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';

export type ButtonKind = 'primary' | 'plain' | 'danger' | 'lost' | 'warn' | 'outline';
export type ButtonSize = 'big' | 'medium' | 'small';

type Props = {
  text: string;
  kind?: ButtonKind;
  size?: ButtonSize;
  icon?: IconName;
  grow?: boolean;
  disabled?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
};

const ICON = 22;
const OFF = 0.4;

const styles = (t: Theme) =>
  StyleSheet.create({
    button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, flexShrink: 0 },
    big: { height: 56, borderRadius: 28, paddingHorizontal: 20 },
    medium: { height: 48, borderRadius: 24, paddingHorizontal: 18 },
    small: { height: 40, borderRadius: 20, paddingHorizontal: 18 },
    grow: { flex: 1, paddingHorizontal: 8 },
    primary: { backgroundColor: t.accent },
    plain: { backgroundColor: t.surfaceRaised },
    danger: { backgroundColor: t.surfaceRaised },
    warn: { backgroundColor: t.surfaceRaised },
    lost: { backgroundColor: t.lost },
    outline: { borderWidth: 1.5, borderColor: t.borderStrong },
    off: { opacity: OFF },
    bigText: sans(17, 600, 22),
    mediumText: sans(16, 600, 20),
    smallText: sans(15, 600, 20),
  });

export function lostInk(t: Theme): string {
  return t.light ? t.lostInk : mix(t.lost, 16, '#000000');
}

export function Button({ text, kind = 'plain', size = 'big', icon, grow = false, disabled = false, label, style, onPress }: Props) {
  const t = useTheme();
  const s = useStyles(styles);
  const ink = { primary: t.accentInk, plain: t.text, danger: t.lost, warn: t.waiting, lost: lostInk(t), outline: t.textMuted }[kind];
  return (
    <Press style={[s.button, s[size], s[kind], grow && s.grow, disabled && s.off, style]} disabled={disabled} label={label || text} onPress={onPress}>
      {icon ? <Icon name={icon} size={ICON} color={ink} /> : null}
      <Text style={[s[`${size}Text`], { color: ink }]} numberOfLines={1}>
        {text}
      </Text>
    </Press>
  );
}
