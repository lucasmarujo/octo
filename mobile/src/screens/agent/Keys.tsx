import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Press } from '../../ui/Press';

type Key = {
  text: string;
  label: string;
  data: string;
};

const FIRST: Key[] = [
  { text: 'esc', label: 'escape', data: '\x1b' },
  { text: 'tab', label: 'tab', data: '\t' },
];
const LAST: Key[] = [
  { text: '↑', label: 'up', data: '\x1b[A' },
  { text: '↓', label: 'down', data: '\x1b[B' },
  { text: '⏎', label: 'enter', data: '\r' },
];
const MORE: Key[] = [
  { text: '^C', label: 'control C', data: '\x03' },
  { text: '^D', label: 'control D', data: '\x04' },
  { text: '^R', label: 'control R', data: '\x12' },
  { text: '^L', label: 'control L', data: '\x0c' },
  { text: '⇧tab', label: 'shift tab', data: '\x1b[Z' },
  { text: '←', label: 'left', data: '\x1b[D' },
  { text: '→', label: 'right', data: '\x1b[C' },
];

const styles = (t: Theme) =>
  StyleSheet.create({
    keys: { gap: 8, paddingHorizontal: 16 },
    row: { flexDirection: 'row', gap: 8 },
    cell: { flexGrow: 1, flexBasis: 0 },
    key: { height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceRaised },
    on: { backgroundColor: t.text },
    text: { ...sans(15, 600, 20), color: t.text },
    textOn: { color: t.bg },
  });

export function Keys({ onKey }: { onKey: (data: string) => void }) {
  const s = useStyles(styles);
  const [more, setMore] = useState(false);
  const draw = (key: Key) => (
    <View key={key.text} style={s.cell}>
      <Press style={s.key} label={key.label} onPress={() => onKey(key.data)}>
        <Text style={s.text}>{key.text}</Text>
      </Press>
    </View>
  );
  return (
    <View style={s.keys}>
      {more ? <Appear style={s.row}>{MORE.map(draw)}</Appear> : null}
      <View style={s.row}>
        {FIRST.map(draw)}
        <View style={s.cell}>
          <Press style={[s.key, more && s.on]} label="more keys" expanded={more} onPress={() => setMore(!more)}>
            <Text style={[s.text, more && s.textOn]}>ctrl</Text>
          </Press>
        </View>
        {LAST.map(draw)}
      </View>
    </View>
  );
}
