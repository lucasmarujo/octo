import React from 'react';
import type { GestureResponderEvent } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { push } from '../../core/nav';
import type { AgentKind } from '../../core/protocol';
import { openAgentMenu } from '../../sheets/AgentMenu';
import type { HereScope } from '../../shell/Here';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import type { MarkState } from '../../ui/AgentMark';
import { AgentMark } from '../../ui/AgentMark';
import { originOf } from '../../ui/origin';
import { Press } from '../../ui/Press';

type Props = {
  id: number;
  name: string;
  kind: AgentKind;
  state: MarkState;
  line: string;
  time: string;
  last?: boolean;
  card?: boolean;
  still?: boolean;
};

const ROW = 72;
const CARD_ROW = 66;

const styles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 20 },
    body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: ROW, paddingRight: 20, borderBottomWidth: 1, borderBottomColor: t.border },
    inCard: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: CARD_ROW, borderBottomWidth: 1, borderBottomColor: t.border },
    last: { borderBottomColor: 'transparent' },
    words: { flex: 1, minWidth: 0, gap: 2 },
    tight: { gap: 1 },
    name: { ...sans(17, 600, 22), color: t.text },
    line: { ...sans(15, 400, 20), color: t.textMuted },
    time: { ...sans(15, 500, 20), color: t.textMuted, fontVariant: ['tabular-nums'] },
  });

function menu(scope: HereScope, id: number): void {
  openAgentMenu(scope, id);
}

export const AgentRow = React.memo(function AgentRow({ id, name, kind, state, line, time, last = false, card = false, still = false }: Props) {
  const s = useStyles(styles);
  const scope = useHere();
  const words = (
    <View style={[s.words, card && s.tight]}>
      <Text style={s.name} numberOfLines={1}>
        {name}
      </Text>
      <Text style={s.line} numberOfLines={1}>
        {line}
      </Text>
    </View>
  );
  const when = time ? <Text style={s.time}>{time}</Text> : null;
  const mark = <AgentMark kind={kind} state={still ? 'still' : state} on={card ? 'surface' : 'bg'} />;
  const open = (event: GestureResponderEvent) => push({ name: 'agent', agent: id }, originOf(event, card ? CARD_ROW : ROW));
  return (
    <Press soft style={card ? [s.inCard, last && s.last] : s.row} label={[name, line, time].filter(Boolean).join(', ')} onPress={open} onLongPress={() => menu(scope, id)}>
      {mark}
      {card ? (
        <>
          {words}
          {when}
        </>
      ) : (
        <View style={[s.body, last && s.last]}>
          {words}
          {when}
        </View>
      )}
    </Press>
  );
});
