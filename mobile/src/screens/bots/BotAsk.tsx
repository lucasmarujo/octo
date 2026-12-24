import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BotAction } from '../../core/bots';
import { ago } from '../../core/home';
import { useSlow } from '../../core/clock';
import { buzz } from '../../core/haptics';
import { pop, push } from '../../core/nav';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { mono, sans, tracking } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Bones } from '../../ui/Bones';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/Head';
import { Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';
import { Face, useBots, useKept } from './parts';

const FACE = 88;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    body: { gap: 20, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
    block: { gap: 8 },
    question: { ...sans(28, 700, 35), ...tracking(28, -0.015), color: t.text },
    about: { ...sans(17, 400, 25), color: t.textMuted },
    command: { borderRadius: 18, backgroundColor: t.termBg, paddingVertical: 14, paddingHorizontal: 16 },
    line: { ...mono(14, 400, 22), color: t.termFg },
    note: { ...sans(15, 400, 20), color: t.textMuted },
    actions: { gap: 10, paddingHorizontal: 20 },
    pair: { flexDirection: 'row', gap: 10 },
    how: { alignItems: 'center', paddingVertical: 8 },
    howText: { ...sans(16, 500, 20), color: t.textMuted },
  });

export function BotAsk({ id }: { id: number }) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const { link, workspace, bots: feed } = useHere();
  useBots('approval', id);
  useSlow(useActive());
  const { bots } = useStore(feed.store);
  const bot = useKept(bots?.find(item => item.id === id) || null);
  const waits = Boolean(bot && bot.waiting !== null && bot.waiting !== undefined);
  const agent = bot && typeof bot.waiting === 'number' ? bot.waiting : null;
  const live = useSelect(link.store, state => state.phase === 'live');
  const session = useSelect(link.store, state => state.overview?.agents.some(item => item.id === agent) || false);
  const question = useSelect(workspace.store, state => (agent === null ? null : state.questions.get(agent) || null));
  if (!bot || !waits) {
    return (
      <View style={s.view}>
        <PageHead title={bot ? bot.name : 'Bot'} onBack={pop} />
        {bot || bots ? <Trouble text="Nothing waits for you here anymore." /> : <Bones />}
      </View>
    );
  }
  const [asked, ...more] = (bot.asking || 'Can I go on?').split('\n');
  const lines = question ? question.body : more.filter(line => line.trim());
  const answer = (type: BotAction) => {
    buzz('done');
    feed.act(type, id);
    pop();
  };
  return (
    <View style={s.view}>
      <PageHead title={bot.name} line={bot.askedAt ? `Asked ${ago(link.now() - bot.askedAt)}` : undefined} onBack={pop} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <Face bot={bot} now={link.now()} size={FACE} />
        <View style={s.block}>
          <Text style={s.question} accessibilityRole="header">
            {question ? question.title : asked}
          </Text>
          {question?.text ? <Text style={s.about}>{question.text}</Text> : null}
        </View>
        {lines.length ? (
          <View style={s.command}>
            {lines.map((line, index) => (
              <Text key={index} style={s.line} selectable>
                {line || ' '}
              </Text>
            ))}
          </View>
        ) : null}
        <Text style={s.note}>The bot waits here until you answer.</Text>
      </ScrollView>
      <View style={[s.actions, { paddingBottom: insets.bottom + 8 }]}>
        <View style={s.pair}>
          <Button grow text="No" disabled={!live} onPress={() => answer('denyBot')} />
          <Button grow kind="primary" text="Yes, go on" disabled={!live} onPress={() => answer('approveBot')} />
        </View>
        <Press soft style={s.how} label="See how it got here" onPress={() => push(session && agent !== null ? { name: 'agent', agent } : { name: 'botTalk', bot: id })}>
          <Text style={s.howText}>See how it got here</Text>
        </Press>
      </View>
    </View>
  );
}
