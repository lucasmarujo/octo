import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { mix } from '../theme/color';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Press } from './Press';

type Props = {
  text: string;
  note?: string;
  icon?: IconName;
  lead?: React.ReactNode;
  dot?: string | null;
  on?: boolean;
  more?: boolean;
  label?: string;
  onPress: () => void;
  onLongPress?: () => void;
};

const GLYPH = 18;
const MORE = 16;
const NOTE_SHARE = 78;

const styles = (t: Theme) =>
  StyleSheet.create({
    chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: t.surfaceRaised, maxWidth: '100%', flexShrink: 0 },
    led: { paddingLeft: 14 },
    on: { backgroundColor: t.text },
    text: { ...sans(16, 600, 20), color: t.text, flexShrink: 1 },
    textOn: { color: t.bg },
    note: { ...sans(15, 400, 20), color: t.textMuted },
    noteOn: { color: mix(t.bg, NOTE_SHARE, t.text) },
    dot: { width: 8, height: 8, borderRadius: 4 },
  });

export function Chip({ text, note, icon, lead, dot, on = false, more = false, label, onPress, onLongPress }: Props) {
  const t = useTheme();
  const s = useStyles(styles);
  return (
    <Press style={[s.chip, Boolean(icon || lead) && s.led, on && s.on]} label={label || (note ? `${text}, ${note}` : text)} selected={on} feel="pick" onPress={onPress} onLongPress={onLongPress}>
      {lead}
      {icon ? <Icon name={icon} size={GLYPH} color={on ? t.bg : t.textMuted} /> : null}
      {dot ? <View style={[s.dot, { backgroundColor: dot }]} /> : null}
      <Text style={[s.text, on && s.textOn]} numberOfLines={1}>
        {text}
      </Text>
      {note ? <Text style={[s.note, on && s.noteOn]}>{note}</Text> : null}
      {more ? <Icon name="chevron" size={MORE} color={t.textMuted} /> : null}
    </Press>
  );
}
