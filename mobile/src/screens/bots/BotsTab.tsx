import React from 'react';
import type { GestureResponderEvent } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { botLine, pausedBot, telegramLine } from '../../core/bots';
import { useSlow } from '../../core/clock';
import { teamLine, visibleGroups } from '../../core/groups';
import { push } from '../../core/nav';
import type { BotView, GroupView } from '../../core/protocol';
import { useStore } from '../../core/store';
import { useBarSpace } from '../../shell/bar';
import { useHere, usePhase } from '../../shell/Here';
import { openTelegram } from '../../sheets/Telegram';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Appear } from '../../ui/Appear';
import { Bones } from '../../ui/Bones';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { BigHead, SectionHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { Mascot } from '../../ui/Mascot';
import { originOf } from '../../ui/origin';
import { Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';
import { Shade } from '../../ui/Shade';
import { Switch } from '../../ui/Switch';
import { Face, lineColor, TeamFace, useBots } from './parts';

const ROW = 76;
const OFF = 0.6;
const SHOWN_OFF = 72;
const HERO_TOP = 16;
const HERO_BOTS = ['morning', 'updates', 'notes'];

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    make: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, borderRadius: 22, paddingLeft: 12, paddingRight: 16, backgroundColor: t.surfaceRaised },
    makeText: { ...sans(16, 600, 20), color: t.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 18 },
    body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: ROW, paddingRight: 20, borderBottomWidth: 1, borderBottomColor: t.border },
    last: { borderBottomColor: 'transparent' },
    words: { flex: 1, minWidth: 0, gap: 2 },
    name: { ...sans(17, 600, 22), color: t.text },
    line: { ...sans(15, 400, 20), color: t.textMuted },
    off: { opacity: OFF },
    other: { paddingHorizontal: 16, paddingTop: 12 },
    hero: { gap: 14, paddingHorizontal: 24 },
    faces: { flexDirection: 'row', gap: 6, paddingBottom: 6 },
    heroTitle: { ...sans(40, 700, 44), ...tracking(40, -0.025), color: t.text },
    heroText: { ...sans(18, 400, 26), color: t.textMuted },
    actions: { gap: 10, paddingTop: 18 },
  });

const BotRow = React.memo(function BotRow({ bot, now, last }: { bot: BotView; now: number; last: boolean }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { bots } = useHere();
  const line = botLine(bot, now);
  const paused = pausedBot(bot, now);
  const waits = bot.waiting !== null && bot.waiting !== undefined;
  const open = (event: GestureResponderEvent) => push(waits ? { name: 'botAsk', bot: bot.id } : { name: 'bot', bot: bot.id }, originOf(event, ROW));
  return (
    <Press soft style={s.row} label={`${bot.name}, ${line.text}`} onPress={open}>
      <View style={paused && !waits ? s.off : null}>
        <Face bot={bot} now={now} />
      </View>
      <View style={[s.body, last && s.last]}>
        <View style={s.words}>
          <Text style={s.name} numberOfLines={1}>
            {bot.name}
          </Text>
          <Text style={[s.line, { color: lineColor(t, line.tone) }]} numberOfLines={1}>
            {line.text}
          </Text>
        </View>
        {waits ? <Icon name="next" size={18} color={t.textMuted} /> : <Switch on={!paused} label={bot.name} flip={on => bots.act(on ? 'resumeBot' : 'pauseBot', bot.id)} />}
      </View>
    </Press>
  );
});

function TeamRow({ group, bots, now, last }: { group: GroupView; bots: BotView[]; now: number; last: boolean }) {
  const t = useTheme();
  const s = useStyles(styles);
  const line = teamLine(group, bots);
  return (
    <Press soft style={s.row} label={`${group.name}, ${line}`} onPress={event => push({ name: 'group', group: group.id }, originOf(event, ROW))}>
      <TeamFace group={group} bots={bots} now={now} />
      <View style={[s.body, last && s.last]}>
        <View style={s.words}>
          <Text style={s.name} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={s.line} numberOfLines={1}>
            {line}
          </Text>
        </View>
        <Icon name="next" size={18} color={t.textMuted} />
      </View>
    </Press>
  );
}

function First() {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const space = useBarSpace();
  return (
    <Animated.ScrollView contentContainerStyle={[s.hero, { paddingTop: insets.top + HERO_TOP, paddingBottom: space }]} showsVerticalScrollIndicator={false}>
      <Appear style={s.faces}>
        {HERO_BOTS.map((seed, index) => (
          <Mascot key={seed} bot={{ id: -1 - index, avatarSeed: seed }} mood="idle" size={SHOWN_OFF} />
        ))}
      </Appear>
      <Text style={s.heroTitle} accessibilityRole="header">
        Bots work while you sleep
      </Text>
      <Text style={s.heroText}>Tell one what to do and when. It does it every time, by itself.</Text>
      <View style={s.actions}>
        <Button kind="primary" text="Pick a ready one" onPress={() => push({ name: 'newBot' })} />
        <Button text="Describe my own" onPress={() => push({ name: 'describe' })} />
      </View>
    </Animated.ScrollView>
  );
}

export function BotsTab() {
  const t = useTheme();
  const s = useStyles(styles);
  const scope = useHere();
  const { link, bots: feed } = scope;
  const phase = usePhase();
  const space = useBarSpace();
  const { bots, groups, status, telegram } = useStore(feed.store);
  useBots('list');
  useSlow(useActive());
  const now = link.now();
  const teams = visibleGroups(groups);

  if (phase === 'live' && !feed.capable()) {
    return (
      <View style={s.view}>
        <BigHead title="Bots" text="Update Octo on the computer to see your bots here." />
      </View>
    );
  }
  if (!bots) {
    return (
      <View style={s.view}>
        <BigHead title="Bots" />
        {status === 'error' && phase === 'live' ? <Trouble text="Could not read the bots from the computer." retry={() => feed.retry()} /> : <Bones />}
      </View>
    );
  }
  if (!bots.length && !teams.length) return <View style={s.view}><First /></View>;
  const chat = telegramLine(telegram);
  return (
    <View style={s.view}>
      <Animated.ScrollView contentContainerStyle={{ paddingBottom: space }} showsVerticalScrollIndicator={false}>
        <BigHead
          tight
          title="Bots"
          right={
            <Press style={s.make} label="New bot" onPress={() => push({ name: 'newBot' })}>
              <Icon name="plus" size={18} color={t.text} />
              <Text style={s.makeText}>New bot</Text>
            </Press>
          }
        />
        {bots.map((bot, index) => (
          <Appear key={bot.id}>
            <BotRow bot={bot} now={now} last={index === bots.length - 1} />
          </Appear>
        ))}
        {teams.length ? <SectionHead title="Teams" /> : null}
        {teams.map((group, index) => (
          <TeamRow key={group.id} group={group} bots={bots} now={now} last={index === teams.length - 1} />
        ))}
        {telegram ? (
          <View style={s.other}>
            <Card>
              <Row last icon="phone" title="Telegram" text={chat.text} textColor={lineColor(t, chat.tone)} more={telegram.configured} onPress={telegram.configured ? () => openTelegram(scope) : undefined} />
            </Card>
          </View>
        ) : null}
      </Animated.ScrollView>
      <Shade />
    </View>
  );
}
