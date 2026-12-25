import { StyleSheet, Text, View } from 'react-native';

import { title } from '../../core/agents';
import { useSecond } from '../../core/clock';
import { credit, fillText, windowName } from '../../core/home';
import model from '../../core/model';
import type { AgentKind, UsageEntry } from '../../core/protocol';
import { useSelect } from '../../core/store';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Bar } from '../../ui/Count';
import { PageScroll, Trouble } from '../../ui/PageScroll';
import { ProviderMark } from '../../ui/ProviderMark';

const MARK = 22;

const styles = (t: Theme) =>
  StyleSheet.create({
    card: { borderRadius: 22, backgroundColor: t.surface, padding: 18, gap: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    name: { ...sans(17, 600, 22), color: t.text, flex: 1 },
    left: { ...sans(17, 600, 22), color: t.text, fontVariant: ['tabular-nums'] },
    note: { ...sans(15, 400, 20), color: t.textMuted },
  });

function Plan({ entry, now, id }: { entry: UsageEntry; now: number; id: string }) {
  const t = useTheme();
  const s = useStyles(styles);
  const most = entry.windows.length ? Math.max(...entry.windows.map(window => window.used)) : null;
  const low = most !== null && most >= model.USAGE_ALERT;
  const headline = most !== null ? `${Math.max(0, Math.round(100 - most))}% left` : entry.credits !== null ? `${credit(entry.credits)} left` : entry.problem ? '' : 'No limit';
  const single = entry.windows.length === 1;
  return (
    <View style={s.card}>
      <View style={s.top}>
        <ProviderMark kind={entry.kind} size={MARK} style={[mono(16, 700, MARK), { color: t.text }]} />
        <Text style={s.name} numberOfLines={1}>
          {title(entry.kind as AgentKind)}
        </Text>
        <Text style={[s.left, low && { color: t.lost }]}>{headline}</Text>
      </View>
      {entry.windows.map(window => {
        const share = Math.min(1, Math.max(0, 1 - window.used / 100));
        return (
          <View key={window.label} style={{ gap: 12 }}>
            <Bar id={`limit:${id}:${entry.kind}:${window.label}`} share={share} color={window.used >= model.USAGE_ALERT ? t.lost : t.accent} track={t.surfaceRaised} height={8} radius={4} />
            <Text style={s.note}>{[single ? '' : `${windowName(window.label)}, ${Math.round(share * 100)}% left`, fillText(window.resetsAt, now)].filter(Boolean).join('. ')}</Text>
          </View>
        );
      })}
      {entry.windows.length ? null : <Text style={s.note}>{entry.credits !== null ? 'You pay as you go' : entry.problem || 'This one has no plan limits'}</Text>}
    </View>
  );
}

export function Limits() {
  const { device, link } = useHere();
  const usage = useSelect(link.store, state => state.usage);
  useSecond(useActive());
  const entries = usage || [];
  return (
    <PageScroll title="Plan limits" line="How much you still have">
      {entries.map(entry => (
        <Plan key={entry.kind} entry={entry} now={link.now()} id={device.id} />
      ))}
      {entries.length ? null : <Trouble text={usage ? 'None of your agents has a plan with limits.' : 'Asking your computer for the limits.'} />}
    </PageScroll>
  );
}
