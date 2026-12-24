import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { buzz } from '../../core/haptics';
import { push } from '../../core/nav';
import type { ChatRow } from '../../core/octo';
import { bypassAsk, chatRows, enableBypassConfirm, gateOf, needsYou, octoCapable, octoMood, startChoice, watchLine } from '../../core/octo';
import type { AgentView, OrchestratorView } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { useBarSpace, useBarTop } from '../../shell/bar';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Bones } from '../../ui/Bones';
import { Brand, Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Composer } from '../../ui/Composer';
import { TOP_GAP } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { useLiftStyle } from '../../ui/lift';
import { Press } from '../../ui/Press';
import { Round } from '../../ui/Round';
import { Said } from '../agent/Said';
import { UserSaid } from '../agent/Talk';

const HERO_MARK = 96;
const HERO_TOP = 40;
const REST = 14;
const NO_AGENTS: AgentView[] = [];

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    hero: { gap: 14, paddingHorizontal: 24 },
    heroMark: { paddingBottom: 24, alignItems: 'flex-start' },
    heroTitle: { ...sans(40, 700, 44), ...tracking(40, -0.025), color: t.text },
    heroText: { ...sans(18, 400, 26), color: t.textMuted },
    heroActions: { gap: 16, paddingTop: 18 },
    small: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center' },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 16, paddingBottom: 12 },
    words: { flex: 1, minWidth: 0 },
    name: { ...sans(24, 700, 28), ...tracking(24, -0.01), color: t.text },
    line: { ...sans(15, 400, 20), color: t.textMuted },
    pillBox: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, borderRadius: 22, paddingLeft: 18, paddingRight: 16, backgroundColor: t.surface },
    dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: t.waiting },
    pillText: { ...sans(17, 600, 22), color: t.text, flex: 1 },
    problem: { ...sans(15, 400, 20), color: t.lost, paddingHorizontal: 20, paddingBottom: 6 },
    list: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 12 },
    item: { paddingTop: 20, gap: 10 },
    acts: { gap: 6 },
    act: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    actText: { ...sans(15, 500, 20), color: t.textMuted, flex: 1 },
    failed: { ...sans(15, 400, 20), color: t.lost },
    thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 20 },
    thinkingText: { ...sans(16, 500, 22), color: t.text },
    empty: { flex: 1, justifyContent: 'flex-end', gap: 6, paddingHorizontal: 20, paddingBottom: 4 },
    emptyTitle: { ...sans(24, 700, 30), color: t.text },
    emptyText: { ...sans(17, 400, 24), color: t.textMuted },
    dock: { paddingHorizontal: 16, paddingTop: 12 },
  });

type HeroProps = {
  title: string;
  text: string;
  children?: React.ReactNode;
};

function Intro({ title, text, children }: HeroProps) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const space = useBarSpace();
  return (
    <Animated.ScrollView style={s.view} contentContainerStyle={[s.hero, { paddingTop: insets.top + HERO_TOP, paddingBottom: space }]} showsVerticalScrollIndicator={false}>
      <Appear style={s.heroMark}>
        <Mark size={HERO_MARK} />
      </Appear>
      <Text style={s.heroTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={s.heroText}>{text}</Text>
      <View style={s.heroActions}>{children}</View>
    </Animated.ScrollView>
  );
}

function TurnOn({ view }: { view: OrchestratorView }) {
  const s = useStyles(styles);
  const { link, workspace } = useHere();
  const live = useSelect(link.store, state => state.phase === 'live');
  const engine = startChoice(view, null);
  const start = () => {
    if (!engine) return;
    const run = () => {
      buzz('done');
      workspace.octo.turnOn(engine, view.mode);
    };
    if (enableBypassConfirm(view)) openConfirm(bypassAsk(null), run, { stay: 'Not now', kind: 'warn' });
    else run();
  };
  return (
    <Intro title="Octo looks after your agents" text="It answers the easy questions and calls you for the big ones.">
      <Button kind="primary" text="Turn on Octo" disabled={!engine || !live} onPress={start} />
      {engine ? (
        <Press soft label="You choose how far it can go" onPress={() => push({ name: 'octoSettings' })}>
          <Text style={s.small}>You choose how far it can go</Text>
        </Press>
      ) : (
        <Text style={s.small}>First install an agent it can think with on the computer, such as Claude or Codex.</Text>
      )}
    </Intro>
  );
}

function Entry({ row, arrive }: { row: ChatRow; arrive: boolean }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { entry } = row;
  if (entry.role === 'you') {
    return (
      <View style={s.item}>
        <UserSaid text={entry.text} />
      </View>
    );
  }
  return (
    <View style={s.item}>
      {entry.failed ? <Text style={s.failed}>{entry.text}</Text> : <Said text={entry.text} arrive={arrive} />}
      {entry.actions.length ? (
        <View style={s.acts}>
          {entry.actions.map((action, index) => (
            <View key={index} style={s.act}>
              <Icon name="check" size={18} color={t.done} />
              <Text style={s.actText}>{action}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Chat({ view }: { view: OrchestratorView }) {
  const s = useStyles(styles);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { link, workspace } = useHere();
  const agents = useSelect(link.store, state => state.overview?.agents) || NO_AGENTS;
  const live = useSelect(link.store, state => state.phase === 'live');
  const lift = useLiftStyle(REST, useBarTop());
  const rows = useMemo(() => chatRows(view.chat).reverse(), [view.chat]);
  const known = useRef(new Set(rows.map(row => row.key))).current;
  const needs = needsYou(view).length;
  return (
    <View style={s.view}>
      <View style={[s.head, { paddingTop: insets.top + TOP_GAP }]}>
        <Brand mood={octoMood(view)} size={40} />
        <View style={s.words}>
          <Text style={s.name} accessibilityRole="header">
            Octo
          </Text>
          <Text style={s.line} numberOfLines={1}>
            {live ? watchLine(view, agents) : 'Reconnecting'}
          </Text>
        </View>
        <Round icon="clock" glyph={20} label="what Octo did" onPress={() => push({ name: 'activity' })} />
        <Round icon="sliders" glyph={20} label="Octo settings" onPress={() => push({ name: 'octoSettings' })} />
      </View>
      {needs ? (
        <Appear style={s.pillBox}>
          <Press soft style={s.pill} label={`${needs} ${needs === 1 ? 'answer' : 'answers'} to check`} onPress={() => push({ name: 'answers' })}>
            <View style={s.dot} />
            <Text style={s.pillText}>{`${needs} ${needs === 1 ? 'answer' : 'answers'} to check`}</Text>
            <Icon name="next" size={18} color={t.textMuted} />
          </Press>
        </Appear>
      ) : null}
      {view.problem ? <Text style={s.problem}>{view.problem}</Text> : null}
      {rows.length || view.thinking ? (
        <FlatList
          inverted
          style={s.list}
          contentContainerStyle={s.content}
          data={rows}
          renderItem={({ item, index }) => <Entry row={item} arrive={index === 0 && !known.has(item.key)} />}
          keyExtractor={row => row.key}
          ListHeaderComponent={
            view.thinking ? (
              <View style={s.thinking}>
                <Mark size={22} turning />
                <Text style={s.thinkingText}>Thinking</Text>
              </View>
            ) : undefined
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <View style={s.empty}>
          <Text style={s.emptyTitle}>What should I do?</Text>
          <Text style={s.emptyText}>Ask how your agents are going, or tell me to start, stop or answer one.</Text>
        </View>
      )}
      <Animated.View style={[s.dock, lift]}>
        <Composer placeholder={live ? 'Ask or give an order' : 'Reconnecting'} disabled={!live || view.thinking} onSend={text => workspace.octo.say(text)} />
      </Animated.View>
    </View>
  );
}

export function OctoTab() {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const { link, workspace } = useHere();
  const phase = useSelect(link.store, state => state.phase);
  const view = useStore(workspace.octo.view);

  useEffect(() => {
    if (phase === 'live' && !workspace.octo.view.get()) workspace.octo.ask();
  }, [workspace, phase]);

  if (!view) {
    if (phase === 'live' && !octoCapable(link.version)) return <Intro title="Octo is not here yet" text="Update Octo on the computer to use it from the phone." />;
    return (
      <View style={[s.view, { paddingTop: insets.top }]}>
        {phase === 'live' || phase === 'connecting' ? <ActivityIndicator style={s.view} /> : <Bones />}
      </View>
    );
  }
  const gate = gateOf(view);
  if (gate === 'ready') return <Chat view={view} />;
  if (gate === 'intro') return <TurnOn view={view} />;
  return <Intro title="Octo is closed on the computer" text="Open the Octo app there and it goes on looking after your agents." />;
}
