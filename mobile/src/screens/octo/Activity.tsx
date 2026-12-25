import { useEffect, useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pop, push } from '../../core/nav';
import type { LogDay } from '../../core/octo';
import { hourOf, logDays, logLine, mergeActivity } from '../../core/octo';
import type { ActivityEntry, OrchestratorView } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Bones } from '../../ui/Bones';
import { Card } from '../../ui/Card';
import { PageHead } from '../../ui/Head';
import type { IconName } from '../../ui/Icon';
import { Icon } from '../../ui/Icon';
import { Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';

const END = 24;
const NO_HANDLED: OrchestratorView['handled'] = [];

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    list: { gap: 12, paddingVertical: 8, paddingHorizontal: 16 },
    day: { gap: 12 },
    dayText: { ...sans(15, 600, 20), color: t.text, paddingHorizontal: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
    words: { flex: 1, minWidth: 0, gap: 2 },
    title: { ...sans(17, 600, 22), color: t.text },
    text: { ...sans(15, 400, 20), color: t.textMuted },
  });

const MARKS: Record<ActivityEntry['outcome'], { icon: IconName; tone: 'done' | 'waiting' | 'lost' }> = {
  answered: { icon: 'check', tone: 'done' },
  denied: { icon: 'stop', tone: 'waiting' },
  escalated: { icon: 'person', tone: 'waiting' },
  failed: { icon: 'close', tone: 'lost' },
};

function Line({ entry, last }: { entry: ActivityEntry; last: boolean }) {
  const s = useStyles(styles);
  const t = useTheme();
  const { workspace } = useHere();
  const line = logLine(entry);
  const mark = MARKS[entry.outcome];
  const open = workspace.findAgent(entry.agent) ? () => push({ name: 'agent', agent: entry.agent }) : undefined;
  return (
    <Press soft style={[s.row, !last && s.divided]} label={`${line.title}, ${line.text}, ${hourOf(entry.at)}`} disabled={!open} onPress={open}>
      <Icon name={mark.icon} size={20} color={t[mark.tone]} />
      <View style={s.words}>
        <Text style={s.title} numberOfLines={2}>
          {line.title}
        </Text>
        <Text style={s.text} numberOfLines={2}>
          {line.text}
        </Text>
      </View>
      <Text style={s.text}>{hourOf(entry.at)}</Text>
    </Press>
  );
}

function Day({ day }: { day: LogDay }) {
  const s = useStyles(styles);
  return (
    <View style={s.day}>
      <Text style={s.dayText}>{day.title}</Text>
      <Card>
        {day.entries.map((entry, index) => (
          <Line key={entry.seq} entry={entry} last={index === day.entries.length - 1} />
        ))}
      </Card>
    </View>
  );
}

export function Activity() {
  const s = useStyles(styles);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { link, workspace } = useHere();
  const { octo } = workspace;
  const log = useStore(octo.log);
  const handled = useSelect(octo.view, view => (view ? view.handled : NO_HANDLED));

  useEffect(() => octo.openLog(), [octo]);

  const days = useMemo(() => logDays(mergeActivity(handled, log.older), link.now()), [handled, log.older, link]);
  const body = () => {
    if (!days.length) return log.asked ? <Trouble text="Octo has not answered anything yet." /> : <Bones />;
    return (
      <FlatList
        data={days}
        renderItem={({ item }) => <Day day={item} />}
        keyExtractor={day => day.key}
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + END }]}
        onEndReached={() => octo.older()}
        onEndReachedThreshold={0.5}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={log.loading ? <ActivityIndicator color={t.textMuted} /> : undefined}
      />
    );
  };
  return (
    <View style={s.view}>
      <PageHead title="What Octo did" onBack={pop} />
      {body()}
    </View>
  );
}
