import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';

type ItemProps = {
  icon?: IconName;
  lead?: React.ReactNode;
  text: string;
  detail?: string | null;
  detailColor?: string;
  value?: string | null;
  valueColor?: string;
  danger?: boolean;
  strong?: boolean;
  tick?: boolean;
  more?: boolean;
  disabled?: boolean;
  trail?: React.ReactNode;
  last?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
};

const GLYPH = 22;
const NEXT = 18;
const OFF = 0.45;

const styles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8 },
    tall: { minHeight: 66 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
    words: { flex: 1, minWidth: 0, gap: 1 },
    text: { ...sans(17, 500, 22), color: t.text },
    strong: sans(17, 600, 22),
    detail: { ...sans(15, 400, 20), color: t.textMuted },
    value: { ...sans(15, 400, 20), color: t.textMuted, flexShrink: 0 },
    off: { opacity: OFF },
  });

export function Menu({ children }: { children: React.ReactNode }) {
  const rows = React.Children.toArray(children).filter(React.isValidElement);
  return <View>{rows.map((row, index) => (index === rows.length - 1 ? React.cloneElement(row as React.ReactElement<{ last?: boolean }>, { last: true }) : row))}</View>;
}

export function Item({ icon, lead, text, detail, detailColor, value, valueColor, danger = false, strong = false, tick = false, more = false, disabled = false, trail, last = false, onPress, onLongPress }: ItemProps) {
  const t = useTheme();
  const s = useStyles(styles);
  const ink = danger ? t.lost : t.text;
  const body = (
    <>
      {lead}
      {icon ? <Icon name={icon} size={GLYPH} color={danger ? t.lost : t.textMuted} /> : null}
      <View style={s.words}>
        <Text style={[s.text, strong && s.strong, { color: ink }]} numberOfLines={1}>
          {text}
        </Text>
        {detail ? (
          <Text style={[s.detail, detailColor ? { color: detailColor } : null]} numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? <Text style={[s.value, valueColor ? { color: valueColor } : null]}>{value}</Text> : null}
      {trail}
      {tick ? <Icon name="check" size={GLYPH} color={t.accent} /> : null}
      {more ? <Icon name="next" size={NEXT} color={t.textMuted} /> : null}
    </>
  );
  const look = [s.row, (strong || detail) && s.tall, !last && s.divided, disabled && s.off];
  if (!onPress) return <View style={look}>{body}</View>;
  return (
    <Press soft style={look} label={[text, detail, value].filter(Boolean).join(', ')} selected={tick} disabled={disabled} onPress={onPress} onLongPress={onLongPress}>
      {body}
    </Press>
  );
}

const circleStyles = (t: Theme) =>
  StyleSheet.create({
    circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceRaised, flexShrink: 0 },
    hollow: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: t.borderStrong },
  });

export function Circle({ icon, hollow = false, children }: { icon?: IconName; hollow?: boolean; children?: React.ReactNode }) {
  const t = useTheme();
  const s = useStyles(circleStyles);
  return (
    <View style={[s.circle, hollow && s.hollow]}>
      {icon ? <Icon name={icon} size={hollow ? 18 : 20} color={hollow ? t.textMuted : t.text} /> : null}
      {children}
    </View>
  );
}
