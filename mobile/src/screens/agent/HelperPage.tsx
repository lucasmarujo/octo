import { useCallback, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { talkCapable } from '../../core/chat';
import { pop } from '../../core/nav';
import type { SubagentView } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { helperLive, helperTitle, isWorking } from '../../core/talk';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Bones } from '../../ui/Bones';
import { PageHead } from '../../ui/Head';
import { Trouble } from '../../ui/PageScroll';
import { LiveRow, Talk } from './Talk';

const NO_HELPERS: SubagentView[] = [];
const FOOT_END = 8;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    asked: { borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 4, marginTop: 12 },
    label: { ...sans(15, 600, 20), color: t.textMuted },
    task: { ...sans(17, 400, 24), color: t.text },
    foot: { paddingTop: 20, paddingHorizontal: 20 },
    footText: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center' },
  });

export function HelperPage({ agent: id, helper }: { agent: number; helper: string }) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const { link, workspace } = useHere();
  const agent = useSelect(link.store, state => state.overview?.agents.find(item => item.id === id) || null);
  const view = useSelect(workspace.helpers, state => (state && state.agent === id ? state.list.find(item => item.id === helper) : null) || null);
  const chat = useStore(workspace.helper);

  useEffect(() => {
    workspace.openHelper(id, helper);
    return () => workspace.leaveHelper();
  }, [workspace, id, helper]);

  const mine = chat && chat.agent === id && chat.helper === helper ? chat : null;
  const first = mine?.blocks[0];
  const task = first && first.type === 'user' && !mine.start ? first.text : '';
  const blocks = mine ? (task ? mine.blocks.slice(1) : mine.blocks) : [];
  const working = Boolean(view && isWorking(view));
  const earlier = useCallback(() => workspace.earlierHelper(), [workspace]);
  const name = agent ? agent.name : 'the agent';
  const above = task ? (
    <View style={s.asked}>
      <Text style={s.label}>What it was asked</Text>
      <Text style={s.task}>{task}</Text>
    </View>
  ) : null;
  const body = () => {
    if (!talkCapable(link.version)) return <Trouble text="Update Octo on the computer to read what helpers do." />;
    if (!mine || !mine.heard) return <Bones count={4} />;
    return <Talk blocks={blocks} heard working={working} helpers={NO_HELPERS} above={above} below={view && working ? <LiveRow line={helperLive(view, blocks)} now={() => link.now()} /> : null} loading={mine.earlier} onEarlier={earlier} />;
  };
  return (
    <View style={s.view}>
      <PageHead title={view ? helperTitle(view) : 'Helper'} line={`Helper of ${name}`} onBack={pop} />
      {body()}
      <View style={[s.foot, { paddingBottom: insets.bottom + FOOT_END }]}>
        <Text style={s.footText}>{`You can watch. To talk, use ${name}.`}</Text>
      </View>
    </View>
  );
}
