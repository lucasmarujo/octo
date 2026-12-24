import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { alive, waiting } from '../../core/agents';
import { attachCapable, uploading } from '../../core/attach';
import { chatCapable } from '../../core/chat';
import { useSecond } from '../../core/clock';
import { pop, push, watching } from '../../core/nav';
import type { AgentView, SubagentView } from '../../core/protocol';
import { settings } from '../../core/settings';
import { useSelect, useStore } from '../../core/store';
import type { HeadLine } from '../../core/talk';
import { busy, headLine, liveLine, silent, turnHelpers } from '../../core/talk';
import { useHere } from '../../shell/Here';
import { openAgentMenu } from '../../sheets/AgentMenu';
import { openAttach } from '../../sheets/Attach';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Bones } from '../../ui/Bones';
import { Button } from '../../ui/Button';
import { Composer } from '../../ui/Composer';
import { PageHead } from '../../ui/Head';
import { useLiftStyle } from '../../ui/lift';
import { Trouble } from '../../ui/PageScroll';
import { Done, Helpers, Queue } from './Cards';
import { Files } from './Files';
import { Keys } from './Keys';
import { MenuPanel, Panel } from './Panel';
import { LiveRow, Talk, UserSaid } from './Talk';
import { Terminal } from './Terminal';

const REST = 8;
const NO_HELPERS: SubagentView[] = [];

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    black: { backgroundColor: t.termBg },
    middle: { flex: 1, minHeight: 0 },
    chat: { flex: 1, backgroundColor: t.bg },
    waiting: { padding: 20 },
    dock: { gap: 12, paddingTop: 12 },
    inner: { paddingHorizontal: 16 },
    away: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center', paddingHorizontal: 20 },
  });

function toneOf(t: Theme, line: HeadLine): string {
  return { accent: t.accent, waiting: t.waiting, done: t.done, lost: t.lost, muted: t.textMuted }[line.tone];
}

function Head({ agent, terminal, onMenu }: { agent: AgentView | null; terminal: boolean; onMenu: () => void }) {
  const t = useTheme();
  const { link } = useHere();
  useSecond(useActive() && busy(agent));
  const line = headLine(agent, link.now(), terminal);
  return <PageHead title={agent ? agent.name : 'Agent'} line={line.text} lineColor={toneOf(t, line)} onBack={pop} action={agent ? { icon: 'dots', label: 'more about this agent', run: onMenu } : undefined} />;
}

function Dock({ agent, terminal }: { agent: AgentView; terminal: boolean }) {
  const s = useStyles(styles);
  const scope = useHere();
  const { link, workspace } = scope;
  const live = useSelect(link.store, state => state.phase === 'live');
  const lift = useLiftStyle(REST);
  const files = useStore(workspace.uploads.store);
  const sending = uploading(files);
  const working = busy(agent) && !agent.starting;
  if (!alive(agent)) {
    return (
      <Animated.View style={[s.dock, s.inner, lift]}>
        <Text style={s.away}>{agent.state === 'lost' ? 'The computer turned off in the middle of this.' : 'It is not running now.'}</Text>
        <Button kind="primary" text="Start it again" disabled={!live} onPress={() => workspace.send({ type: 'restart', agent: agent.id })} />
      </Animated.View>
    );
  }
  const send = (text: string) => {
    if (!live) return false;
    return files.length ? workspace.submitWithFiles(text) : workspace.submit(text);
  };
  const attach = attachCapable(link.version) && agent.kind !== 'terminal';
  const placeholder = terminal ? 'Type a command' : agent.state === 'done' ? 'Ask for something else' : 'Message';
  const stop = sending ? () => workspace.uploads.cancel() : working && !terminal ? () => workspace.interrupt() : undefined;
  return (
    <Animated.View style={[s.dock, lift]}>
      {terminal ? <Keys onKey={data => workspace.keys(data)} /> : <Queue scope={scope} agent={agent} />}
      <Files files={files} onRemove={key => workspace.uploads.remove(key)} />
      <View style={s.inner}>
        <Composer placeholder={live ? placeholder : 'Reconnecting'} plain={terminal} disabled={!live} sendable={!sending && (terminal || files.length > 0)} onSend={send} onAdd={attach ? () => openAttach(scope) : undefined} onStop={stop} stopLabel={sending ? 'stop sending the files' : undefined} />
      </View>
    </Animated.View>
  );
}

export function AgentPage({ id }: { id: number }) {
  const s = useStyles(styles);
  const active = useActive();
  const scope = useHere();
  const { link, workspace } = scope;
  const agent = useSelect(link.store, state => state.overview?.agents.find(item => item.id === id) || null);
  const heard = useSelect(link.store, state => Boolean(state.overview));
  const chat = useStore(workspace.chat);
  const approval = useSelect(workspace.store, state => (state.agent === id ? state.approval : null));
  const menu = useSelect(workspace.store, state => state.agent === id && state.menu);
  const known = useStore(workspace.helpers);
  const [picked, setPicked] = useState<'chat' | 'terminal' | null>(null);

  useEffect(() => {
    workspace.openAgent(id);
    return () => workspace.leaveAgent(id);
  }, [workspace, id]);

  useEffect(() => {
    if (!active) return undefined;
    watching.set({ device: link.id, agent: id });
    return () => watching.set(null);
  }, [active, link.id, id]);

  const mine = chat && chat.agent === id ? chat : null;
  const mute = Boolean(agent && (agent.kind === 'terminal' || !chatCapable(link.version) || silent(agent, mine, link.now())));
  const terminal = mute || (picked || settings.get().opens) === 'terminal';
  const raw = picked === 'terminal' && !mute;
  const list = known && known.agent === id ? known.list : NO_HELPERS;
  const helpers = useMemo(() => turnHelpers(agent, list), [agent, list]);
  const working = busy(agent);
  const blocks = mine ? mine.blocks : [];
  const earlier = useCallback(() => workspace.earlier(), [workspace]);
  const openHelper = useCallback((helper: string) => push({ name: 'helper', agent: id, helper }), [id]);
  const more = () => openAgentMenu(scope, id, mute ? undefined : { text: terminal ? 'Back to the chat' : 'Open the terminal', run: () => setPicked(terminal ? 'chat' : 'terminal') });

  if (!agent) {
    return (
      <View style={s.view}>
        <Head agent={null} terminal={false} onMenu={more} />
        {heard ? <Trouble text="This agent is not here anymore." /> : <Bones count={4} />}
      </View>
    );
  }
  const live = working && !approval && !waiting(agent) ? liveLine(agent, blocks, helpers) : null;
  const asked = !blocks.length && agent.task ? <UserSaid text={agent.task} /> : null;
  const below = (
    <>
      {asked}
      <Helpers list={helpers} onHelper={openHelper} />
      {live ? <LiveRow line={live} now={() => link.now()} /> : null}
      {!working && !waiting(agent) ? <Done scope={scope} agent={agent} /> : null}
    </>
  );
  const dock = approval && !raw ? <Panel key={approval.question.id} question={approval.question} answered={approval.answered} onAnswer={reply => workspace.answer(reply)} /> : menu && !terminal ? <MenuPanel onTerminal={() => setPicked('terminal')} /> : <Dock agent={agent} terminal={terminal} />;
  return (
    <View style={[s.view, terminal && s.black]}>
      <Head agent={agent} terminal={terminal} onMenu={more} />
      <View style={s.middle}>
        <Terminal hidden={!terminal} />
        {terminal ? null : (
          <View style={s.chat}>
            {mine && (mine.heard || asked) ? <Talk blocks={blocks} heard={mine.heard} working={working} helpers={list} below={below} loading={mine.earlier} onEarlier={earlier} onHelper={openHelper} /> : <Bones count={4} />}
          </View>
        )}
      </View>
      {dock}
    </View>
  );
}
