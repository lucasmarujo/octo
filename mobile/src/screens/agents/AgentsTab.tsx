import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { talkCapable } from '../../core/chat';
import { useSlow } from '../../core/clock';
import type { Homed, Row } from '../../core/home';
import { ago, calmOf, leave, left, lineOf, rowsOf, sorted, timeOf } from '../../core/home';
import { nav, push, watching } from '../../core/nav';
import type { AgentView } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { inView } from '../../core/views';
import { useBarSpace } from '../../shell/bar';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useReduced } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { useActive } from '../../ui/active';
import type { MarkState } from '../../ui/AgentMark';
import { Appear, slide } from '../../ui/Appear';
import { Bones } from '../../ui/Bones';
import { Brand } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { BigHead, SectionHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { originOf } from '../../ui/origin';
import { Press } from '../../ui/Press';
import { Shade } from '../../ui/Shade';
import { AgentRow } from './AgentRow';
import { ComputerRow } from './Computer';
import { Needs } from './Needs';
import { Plans } from './Plans';

const IDEAS = ['Fix a failing test', 'Explain this project to me', 'Review my last changes'];
const MARK = 64;
const IDEA = 60;
const DIMMED = 0.55;
const LATE_MS = 6000;
const REST_MS = 700;
const STEP_MS = 50;
const FIRST = 12;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    first: { gap: 10, paddingTop: 64, paddingBottom: 26, paddingHorizontal: 20 },
    firstTitle: { ...sans(34, 700, 40), ...tracking(34, -0.02), color: t.text },
    firstText: { ...sans(17, 400, 25), color: t.textMuted },
    ideas: { gap: 10, paddingHorizontal: 16 },
    idea: { flexDirection: 'row', alignItems: 'center', height: IDEA, borderRadius: 22, paddingLeft: 20, paddingRight: 18, backgroundColor: t.surface },
    ideaText: { ...sans(17, 500, 22), color: t.text, flex: 1 },
    pair: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 14 },
    inset: { paddingHorizontal: 20 },
    cards: { paddingHorizontal: 16 },
    followed: { paddingBottom: 10 },
    dimmed: { opacity: DIMMED },
    empty: { ...sans(17, 400, 24), color: t.textMuted, paddingHorizontal: 20, paddingTop: 24 },
  });

export function markOf(agent: AgentView): MarkState {
  if (agent.starting) return 'working';
  if (agent.kind === 'terminal') return agent.state === 'working' ? 'working' : agent.state === 'paused' ? 'waiting' : 'still';
  if (agent.state === 'working') return 'working';
  if (agent.state === 'paused') return 'waiting';
  return agent.state === 'done' ? 'done' : 'still';
}

function useLate(away: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!away) return undefined;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [away]);
  return late;
}

function FirstTime() {
  const t = useStyles(styles);
  return (
    <>
      <View style={t.first}>
        <Appear>
          <Brand mood="idle" size={MARK} />
        </Appear>
        <Appear delay={STEP_MS}>
          <Text style={t.firstTitle} accessibilityRole="header">
            What do you want done?
          </Text>
        </Appear>
        <Appear delay={STEP_MS * 2}>
          <Text style={t.firstText}>Pick an idea or tap + and write your own.</Text>
        </Appear>
      </View>
      <View style={t.ideas}>
        {IDEAS.map((idea, index) => (
          <Appear key={idea} delay={STEP_MS * (index + 3)}>
            <Press soft style={t.idea} label={idea} onPress={event => push({ name: 'task', text: idea }, originOf(event, IDEA))}>
              <Text style={t.ideaText}>{idea}</Text>
              <Next />
            </Press>
          </Appear>
        ))}
      </View>
    </>
  );
}

function Next() {
  const s = useStyles(nextStyles);
  return <Icon name="next" size={18} color={s.ink.color} />;
}

const nextStyles = (t: Theme) => StyleSheet.create({ ink: { color: t.textMuted } });

function Cut({ agents, now, last }: { agents: AgentView[]; now: number; last: boolean }) {
  const s = useStyles(styles);
  const { device, link, workspace } = useHere();
  const ids = agents.map(agent => agent.id);
  const again = () => {
    if (talkCapable(link.version)) workspace.send({ type: 'recover', session: agents[0].session, agents: ids });
    else [...new Set(agents.map(agent => agent.session))].forEach(session => workspace.send({ type: 'recover', session }));
  };
  const stay = () => {
    leave(device.id, agents, workspace.agents());
    if (talkCapable(link.version)) workspace.send({ type: 'leaveLost', agents: ids });
  };
  return (
    <>
      <View style={s.pair}>
        <Button grow text={agents.length === 1 ? 'Leave it' : 'Leave them'} onPress={stay} />
        <Button grow kind="primary" text={agents.length === 1 ? 'Continue' : 'Continue all'} onPress={again} />
      </View>
      <View style={[s.cards, last ? null : s.followed]}>
        <Card>
          {agents.map(agent => (
            <AgentRow key={agent.id} card still id={agent.id} name={agent.name} kind={agent.kind} state="still" line={lineOf(agent, now)} time={timeOf(agent, now)} />
          ))}
        </Card>
      </View>
    </>
  );
}

export function useHomed(): Homed {
  const { device, link, workspace, bots, flows } = useHere();
  const { overview, usage } = useStore(link.store);
  const filter = useSelect(workspace.store, state => state.filter);
  const savedView = useSelect(workspace.store, state => state.savedView);
  const answered = useSelect(workspace.store, state => state.answered);
  const gone = useStore(left);
  const asks = useStore(flows.store);
  const octo = useStore(workspace.octo.view);
  const listed = useSelect(bots.store, state => state.bots);
  return useMemo(() => {
    const everyone = overview ? overview.agents : [];
    const inSession = filter === null ? everyone : everyone.filter(agent => agent.session === filter);
    const view = overview?.views?.find(item => item.id === savedView);
    const agents = view ? inView(inSession, view, usage, everyone) : inSession;
    return sorted({ device: device.id, agents, answered, left: gone, octo, bots: listed, flows: asks, whole: filter === null && !view });
  }, [device.id, overview, usage, filter, savedView, answered, gone, octo, listed, asks]);
}

function useWhole(): boolean {
  const { link, workspace, bots } = useHere();
  const heard = useSelect(link.store, state => state.overview !== null);
  const octo = useSelect(workspace.octo.view, view => view !== null);
  const listed = useSelect(bots.store, state => state.bots !== null);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!heard) return undefined;
    const timer = setTimeout(() => setWaited(true), REST_MS);
    return () => clearTimeout(timer);
  }, [heard]);
  return heard && ((octo && listed) || waited);
}

export function AgentsTab() {
  const s = useStyles(styles);
  const reduced = useReduced();
  const active = useActive();
  const space = useBarSpace();
  const { device, link, workspace } = useHere();
  const { phase, overview } = useStore(link.store);
  const questions = useSelect(workspace.store, state => state.questions);
  const chosen = useSelect(workspace.store, state => state.filter !== null || state.savedView !== null);
  const tab = useSelect(nav, state => state.tab);
  const homed = useHomed();
  const late = useLate(phase === 'connecting');
  const away = phase === 'offline' || (phase === 'connecting' && late);
  useSlow(active);

  useEffect(() => {
    if (!active || tab !== 'agents') return undefined;
    watching.set({ device: device.id, agent: null });
    return () => watching.set(null);
  }, [active, tab, device.id]);

  const now = link.now();
  const rows = useMemo(() => rowsOf(homed), [homed]);
  const known = useWhole();
  const first = known && !away && !chosen && overview !== null && overview.agents.length === 0;
  const calm = calmOf(phase, homed, known ? overview : null, late);
  const lastSeen = overview ? Date.now() - link.store.get().skew - overview.now : 0;

  const render = useCallback(
    ({ item }: { item: Row }) => {
      if (item.type === 'section') return <SectionHead title={item.title} note={item.note} onPress={item.all ? () => push({ name: 'resting' }) : undefined} />;
      const { agent } = item;
      const row = <AgentRow id={agent.id} name={agent.name} kind={agent.kind} state={markOf(agent)} line={lineOf(agent, now, away)} time={timeOf(agent, now)} last={item.last} still={away} />;
      return away ? <View style={s.dimmed}>{row}</View> : row;
    },
    [now, away, s],
  );

  const head = (
    <>
      <BigHead above={<ComputerRow />} title={first ? '' : calm.title} text={first ? null : calm.text} tight={!homed.needs.length && !away && !homed.cut.length && known} />
      {first ? (
        <FirstTime />
      ) : (
        <>
          {away ? (
            <View style={s.inset}>
              <Button text="Try now" onPress={() => link.retryNow()} />
            </View>
          ) : known ? (
            <Plans after={!homed.needs.length && !homed.cut.length} />
          ) : null}
          {known && !away && homed.cut.length ? <Cut agents={homed.cut} now={now} last={!homed.needs.length} /> : null}
          {known && !away && homed.needs.length ? <Needs needs={homed.needs} questions={questions} now={now} /> : null}
          {!known && !away ? <Bones /> : null}
          {away && known ? <SectionHead title={`How it was ${ago(lastSeen)}`} /> : null}
          {known && !away && chosen && !rows.length && !homed.needs.length && !homed.cut.length ? <Text style={s.empty}>No agents here. Tap + to start one.</Text> : null}
        </>
      )}
    </>
  );
  const list: Row[] = away
    ? [...homed.needs.flatMap(need => (need.type === 'agent' ? [need.agent] : [])), ...homed.working, ...homed.ready].map((agent, index, all) => ({ type: 'agent', key: `r${agent.id}`, agent, last: index === all.length - 1, rests: false }))
    : rows;
  return (
    <View style={s.view}>
      <Animated.FlatList
        data={first || !known ? [] : list}
        renderItem={render}
        keyExtractor={item => item.key}
        ListHeaderComponent={head}
        contentContainerStyle={{ paddingBottom: space }}
        itemLayoutAnimation={reduced ? undefined : slide}
        initialNumToRender={FIRST}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />
      <Shade />
    </View>
  );
}
