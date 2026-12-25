import { StyleSheet, Text, View } from 'react-native';

import { title } from '../../core/agents';
import type { Plan } from '../../core/home';
import { planLabel, plansOf } from '../../core/home';
import { push } from '../../core/nav';
import type { AgentKind } from '../../core/protocol';
import { useSelect } from '../../core/store';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans } from '../../theme/type';
import { Bar, Count } from '../../ui/Count';
import { Press } from '../../ui/Press';
import { ProviderMark } from '../../ui/ProviderMark';
import { originOf } from '../../ui/origin';

const MARK = 18;
const SHOWN = 5;
const HEIGHT = 60;

const styles = (t: Theme) =>
  StyleSheet.create({
    plans: { flexDirection: 'row', gap: 18, paddingHorizontal: 20, paddingBottom: 20 },
    after: { paddingTop: 10, paddingBottom: 4 },
    plan: { flex: 1, gap: 8 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    text: { ...sans(15, 600, 18), color: t.text, fontVariant: ['tabular-nums'] },
  });

const percent = (value: number) => `${Math.round(value)}%`;

function One({ plan, id }: { plan: Plan; id: string }) {
  const t = useTheme();
  const s = useStyles(styles);
  const color = plan.low ? t.lost : t.accent;
  const ink = plan.low ? { color: t.lost } : null;
  return (
    <View style={s.plan}>
      <View style={s.top}>
        <ProviderMark kind={plan.kind} size={MARK} style={[mono(13, 700, MARK), { color: t.text }]} />
        {plan.share === null ? (
          <Text style={[s.text, ink]} numberOfLines={1}>
            {plan.text}
          </Text>
        ) : (
          <Count id={`${id}:${plan.kind}`} value={Math.round(plan.share * 100)} format={percent} style={[s.text, ink]} />
        )}
      </View>
      {plan.share === null ? null : <Bar id={`${id}:${plan.kind}`} share={plan.share} color={color} track={t.surfaceRaised} height={4} radius={2} />}
    </View>
  );
}

export function Plans({ after }: { after: boolean }) {
  const s = useStyles(styles);
  const { device, link } = useHere();
  const usage = useSelect(link.store, state => state.usage);
  const plans = plansOf(usage);
  if (!plans.length) return null;
  const shown = [...plans].sort((first, second) => Number(second.low) - Number(first.low)).slice(0, SHOWN);
  const kept = plans.filter(plan => shown.includes(plan));
  const label = plans.map(plan => planLabel(plan, title(plan.kind as AgentKind))).join('. ');
  return (
    <Press soft style={[s.plans, after && s.after]} label={`Plan limits. ${label}`} onPress={event => push({ name: 'limits' }, originOf(event, HEIGHT))}>
      {kept.map(plan => (
        <One key={plan.kind} plan={plan} id={device.id} />
      ))}
    </Press>
  );
}
