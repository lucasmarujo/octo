import { StyleSheet, Text, View } from 'react-native';

import { mergeAsk } from '../../core/agents';
import { push, write } from '../../core/nav';
import type { AgentView, QueuedView, SubagentView } from '../../core/protocol';
import { changeCount, helperLine, helpersNote, helperTitle, isWorking, linesInOut, queueLine } from '../../core/talk';
import type { HereScope } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Item, Menu } from '../../ui/Menu';
import { Press } from '../../ui/Press';
import { closeSheet, openSheet } from '../../ui/Sheet';

const GLYPH = 20;
const FOLDED = 4;

const styles = (t: Theme) =>
  StyleSheet.create({
    card: { borderRadius: 22, backgroundColor: t.surface, paddingHorizontal: 16 },
    helpers: { paddingTop: 14, paddingBottom: 4 },
    head: { flexDirection: 'row', alignItems: 'center', paddingBottom: 4 },
    headText: { ...sans(15, 600, 20), color: t.text, flex: 1 },
    note: { ...sans(15, 400, 20), color: t.textMuted },
    helper: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
    words: { flex: 1, minWidth: 0 },
    name: { ...sans(16, 600, 22), color: t.text },
    done: { gap: 16, paddingTop: 18, paddingBottom: 16 },
    doneHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    doneTitle: { ...sans(17, 600, 22), color: t.text },
    pair: { flexDirection: 'row', gap: 10 },
    queue: { gap: 8, paddingHorizontal: 16 },
    queued: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, paddingVertical: 12, paddingLeft: 18, paddingRight: 8, backgroundColor: t.surface },
    queuedText: { ...sans(16, 500, 22), color: t.text },
    now: { height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: t.surfaceRaised },
    nowText: { ...sans(15, 600, 20), color: t.text },
  });

export function Helpers({ list, onHelper }: { list: SubagentView[]; onHelper: (id: string) => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  if (!list.length) return null;
  return (
    <Appear style={[s.card, s.helpers]}>
      <View style={s.head}>
        <Text style={s.headText}>{`${list.length} ${list.length === 1 ? 'helper' : 'helpers'}`}</Text>
        <Text style={s.note}>{helpersNote(list)}</Text>
      </View>
      {list.map((helper, index) => {
        const title = helperTitle(helper);
        const line = helperLine(helper);
        const row = (
          <>
            {isWorking(helper) ? <Mark size={GLYPH} turning /> : <Icon name={helper.state === 'stopped' ? 'close' : 'check'} size={GLYPH} color={helper.state === 'stopped' ? t.textMuted : t.done} />}
            <View style={s.words}>
              <Text style={s.name} numberOfLines={1}>
                {title}
              </Text>
              <Text style={s.note} numberOfLines={1}>
                {line}
              </Text>
            </View>
            {helper.id ? <Icon name="next" size={18} color={t.textMuted} /> : null}
          </>
        );
        const look = [s.helper, index < list.length - 1 && s.divided];
        return helper.id ? (
          <Press key={helper.id} soft style={look} label={`${title}, ${line}`} onPress={() => onHelper(helper.id!)}>
            {row}
          </Press>
        ) : (
          <View key={`${helper.startedAt}:${index}`} style={look}>
            {row}
          </View>
        );
      })}
    </Appear>
  );
}

function testWords(agent: AgentView): string {
  if (agent.test === 'passed') return 'All tests pass';
  if (agent.test === 'failed') return 'Some tests fail';
  if (agent.test === 'running') return 'Running the tests';
  return '';
}

export function askMerge(scope: HereScope, agent: AgentView, done?: () => void): void {
  openConfirm(
    mergeAsk(agent),
    () => {
      scope.workspace.send({ type: 'merge', agent: agent.id });
      done?.();
    },
    { stay: 'Not now', kind: 'primary' },
  );
}

export function Done({ scope, agent }: { scope: HereScope; agent: AgentView }) {
  const t = useTheme();
  const s = useStyles(styles);
  const changes = agent.changes && agent.changes.files ? agent.changes : null;
  const tests = testWords(agent);
  if (!changes && !tests) return null;
  return (
    <Appear style={[s.card, s.done]}>
      <View style={s.doneHead}>
        <Icon name="file" size={22} color={t.text} />
        <View style={s.words}>
          <Text style={s.doneTitle}>{changes ? changeCount(changes.files) : tests}</Text>
          {changes ? <Text style={s.note}>{[linesInOut(changes.insertions, changes.deletions), tests].filter(Boolean).join('. ')}</Text> : null}
        </View>
      </View>
      {changes && agent.branch ? (
        <View style={s.pair}>
          <Button grow text="See changes" onPress={() => push({ name: 'changes', agent: agent.id })} />
          <Button grow kind="primary" text="Merge" onPress={() => askMerge(scope, agent)} />
        </View>
      ) : null}
    </Appear>
  );
}

function openQueued(scope: HereScope, agent: AgentView, item: QueuedView, index: number): void {
  const { workspace } = scope;
  const act = (run: () => void) => () => {
    closeSheet();
    run();
  };
  openSheet({
    title: 'Message waiting',
    text: item.text,
    content: (
      <Menu>
        <Item icon="send" text="Send now" onPress={act(() => workspace.send({ type: 'queueSendNow', agent: agent.id, id: item.id }))} />
        <Item
          icon="pencil"
          text="Change it"
          onPress={act(() =>
            write({
              title: 'Change the message',
              initial: item.text,
              long: true,
              done: text => workspace.send({ type: 'queueEdit', agent: agent.id, id: item.id, text }),
            }),
          )}
        />
        {index > 0 ? <Item icon="up" text="Send it before the others" onPress={act(() => workspace.send({ type: 'queueMove', agent: agent.id, id: item.id, by: -index }))} /> : null}
        <Item icon="trash" danger text="Remove it" onPress={act(() => workspace.send({ type: 'queueRemove', agent: agent.id, id: item.id }))} />
      </Menu>
    ),
  });
}

export function Queue({ scope, agent }: { scope: HereScope; agent: AgentView }) {
  const s = useStyles(styles);
  const list = agent.queue || [];
  if (!list.length) return null;
  const shown = list.slice(0, FOLDED);
  return (
    <View style={s.queue}>
      {shown.map((item, index) => (
        <Appear key={item.id} shrink style={s.queued}>
          <Press soft style={s.words} label={`${item.text}, ${queueLine(index, agent)}`} onPress={() => openQueued(scope, agent, item, index)}>
            <Text style={s.queuedText} numberOfLines={2}>
              {item.text}
            </Text>
            <Text style={s.note}>{list.length > FOLDED && index === FOLDED - 1 ? `And ${list.length - FOLDED} more after this` : queueLine(index, agent)}</Text>
          </Press>
          <Press style={s.now} label="Send now" onPress={() => scope.workspace.send({ type: 'queueSendNow', agent: agent.id, id: item.id })}>
            <Text style={s.nowText}>Send now</Text>
          </Press>
        </Appear>
      ))}
    </View>
  );
}
