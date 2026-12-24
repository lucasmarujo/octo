import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';
import { Switch } from './Switch';

type RowProps = {
  icon?: IconName;
  iconColor?: string;
  lead?: React.ReactNode;
  title: string;
  text?: string | null;
  textColor?: string;
  color?: string;
  value?: string | null;
  trail?: React.ReactNode;
  tick?: boolean;
  more?: boolean;
  tall?: number;
  lines?: number;
  label?: string;
  disabled?: boolean;
  onPress?: () => void;
  last?: boolean;
};

type ToggleProps = Pick<RowProps, 'icon' | 'title' | 'text' | 'tall' | 'last' | 'disabled'> & {
  on: boolean;
  flip: (on: boolean) => void;
};

const GLYPH = 22;
const NEXT = 18;
const TALL = 66;
const PLAIN = 58;
const OFF = 0.45;

const styles = (t: Theme) =>
  StyleSheet.create({
    card: { borderRadius: 22, backgroundColor: t.surface, paddingVertical: 4, paddingHorizontal: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
    words: { flex: 1, minWidth: 0, gap: 1 },
    title: { ...sans(17, 600, 22), color: t.text },
    text: { ...sans(15, 400, 20), color: t.textMuted },
    value: { ...sans(16, 400, 20), color: t.textMuted, flexShrink: 0, maxWidth: '45%' },
    off: { opacity: OFF },
  });

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = useStyles(styles);
  const rows = React.Children.toArray(children).filter(React.isValidElement);
  if (!rows.length) return null;
  return <View style={[s.card, style]}>{rows.map((row, index) => (index === rows.length - 1 ? React.cloneElement(row as React.ReactElement<{ last?: boolean }>, { last: true }) : row))}</View>;
}

export function Row({ icon, iconColor, lead, title, text, textColor, color, value, trail, tick = false, more = false, tall, lines = 1, label, disabled = false, onPress, last = false }: RowProps) {
  const t = useTheme();
  const s = useStyles(styles);
  const body = (
    <>
      {lead}
      {icon ? <Icon name={icon} size={GLYPH} color={iconColor || color || t.textMuted} /> : null}
      <View style={s.words}>
        <Text style={[s.title, color ? { color } : null]} numberOfLines={lines}>
          {title}
        </Text>
        {text ? (
          <Text style={[s.text, textColor ? { color: textColor } : null]} numberOfLines={lines === 1 ? 2 : lines}>
            {text}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={s.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trail}
      {tick ? <Icon name="check" size={GLYPH} color={t.accent} /> : null}
      {more ? <Icon name="next" size={NEXT} color={t.textMuted} /> : null}
    </>
  );
  const look = [s.row, { minHeight: tall ?? (text ? TALL : PLAIN) }, !last && s.divided, disabled && s.off];
  if (!onPress) return <View style={look}>{body}</View>;
  return (
    <Press soft style={look} label={label || (text ? `${title}, ${text}` : title)} selected={tick} disabled={disabled} onPress={onPress}>
      {body}
    </Press>
  );
}

export function ToggleRow({ icon, title, text, tall, on, flip, last, disabled }: ToggleProps) {
  return <Row icon={icon} title={title} text={text} tall={tall} last={last} lines={2} disabled={disabled} trail={<Switch on={on} label={title} disabled={disabled} flip={flip} />} />;
}
