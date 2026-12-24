import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { editable, failedRun, nextText, pausedBot, runLine, spentLine, triggerText, whenText } from '../../core/bots';
import { useSlow } from '../../core/clock';
import { pop, push } from '../../core/nav';
import type { BotRun } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { openBotMenu } from '../../sheets/BotMenu';
import { openRun } from '../../sheets/BotRun';
import { openWhen } from '../../sheets/When';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Bones } from '../../ui/Bones';
import { Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { PageHead, SectionHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { Note, Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';
import { Switch } from '../../ui/Switch';
import { Face, lineColor, useBots, useKept } from './parts';

const FACE = 104;
const END = 24;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    who: { alignItems: 'center', gap: 4, paddingHorizontal: 20, paddingBottom: 20 },
    name: { ...sans(28, 700, 34), ...tracking(28, -0.015), color: t.text, textAlign: 'center' },
    does: { ...sans(16, 400, 22), color: t.textMuted, textAlign: 'center' },
    pair: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
    part: { gap: 12, paddingHorizontal: 16 },
    when: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, borderRadius: 22, paddingHorizontal: 16, backgroundColor: t.surface },
    whenOpen: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68 },
    words: { flex: 1, minWidth: 0, gap: 2 },
    title: { ...sans(17, 600, 22), color: t.text },
    text: { ...sans(15, 400, 20), color: t.textMuted },
    run: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
  });

function Run({ run, now, last, onPress }: { run: BotRun; now: number; last: boolean; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  const line = runLine(run);
  const when = whenText(run.at, now);
  return (
    <Press soft style={[s.run, !last && s.divided]} label={`${line.text}, ${when}`} onPress={onPress}>
      {run.result === 'running' ? <Mark size={20} turning /> : <Icon name={failedRun(run) ? 'close' : line.tone === 'done' ? 'check' : 'clock'} size={20} color={lineColor(t, line.tone)} />}
      <View style={s.words}>
        <Text style={s.title} numberOfLines={2}>
          {line.text}
        </Text>
        <Text style={s.text}>{when}</Text>
      </View>
      <Icon name="next" size={18} color={t.textMuted} />
    </Press>
  );
}

export function BotPage({ id }: { id: number }) {
  const t = useTheme();
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const scope = useHere();
  const { link, bots: feed } = scope;
  useBots('history', id);
  useSlow(useActive());
  const { bots, detail } = useStore(feed.store);
  const live = useSelect(link.store, state => state.phase === 'live');
  const bot = useKept((detail && detail.id === id ? detail : bots?.find(item => item.id === id)) || null);
  const now = link.now();
  if (!bot) {
    return (
      <View style={s.view}>
        <PageHead onBack={pop} />
        {bots ? <Trouble text="This bot is not here anymore." /> : <Bones />}
      </View>
    );
  }
  const waits = bot.waiting !== null && bot.waiting !== undefined;
  const paused = pausedBot(bot, now);
  const can = editable(bot);
  const next = nextText(bot, now);
  return (
    <View style={s.view}>
      <PageHead onBack={pop} action={{ icon: 'dots', label: 'more about this bot', run: () => openBotMenu(scope, bot) }} />
      <Animated.ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + END }} showsVerticalScrollIndicator={false}>
        <View style={s.who}>
          <Face bot={bot} now={now} size={FACE} />
          <Text style={s.name} accessibilityRole="header">
            {bot.name}
          </Text>
          <Text style={s.does} numberOfLines={3}>
            {bot.instructions.split('\n')[0]}
          </Text>
        </View>
        <View style={s.pair}>
          {waits ? <Button grow kind="primary" text="Answer it" onPress={() => push({ name: 'botAsk', bot: id })} /> : <Button grow kind="primary" text={bot.running ? 'Working' : 'Run now'} disabled={bot.running || !live} onPress={() => feed.act('runBot', id)} />}
          <Button grow text="Talk" onPress={() => push({ name: 'botTalk', bot: id })} />
        </View>
        <View style={s.part}>
          <View style={s.when}>
            <Press soft style={s.whenOpen} label={`${triggerText(bot)}${can ? ', change it' : ''}`} disabled={!can} onPress={() => openWhen(scope, bot)}>
              <Icon name="clock" size={22} color={t.textMuted} />
              <View style={s.words}>
                <Text style={s.title}>{triggerText(bot)}</Text>
                <Text style={s.text}>{next || (paused ? 'Turned off' : 'Turned on')}</Text>
              </View>
            </Press>
            <Switch on={!paused} label={bot.name} flip={on => feed.act(on ? 'resumeBot' : 'pauseBot', id)} />
          </View>
          <SectionHead inset title="What it did" note={spentLine(bot)} />
          {bot.history.length ? (
            <Card>
              {bot.history.map((run, index) => (
                <Run key={`${run.at}:${index}`} run={run} now={now} last={index === bot.history.length - 1} onPress={() => openRun(scope, run, now)} />
              ))}
            </Card>
          ) : (
            <Note text="Nothing yet. Tap Run now to try it." />
          )}
        </View>
      </Animated.ScrollView>
    </View>
  );
}
