import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alive, idleRunning, removeAllAsk, stopAllAsk } from '../../core/agents';
import { useSlow } from '../../core/clock';
import { lineOf, removable, timeOf } from '../../core/home';
import { pop } from '../../core/nav';
import type { AgentView } from '../../core/protocol';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { useActive } from '../../ui/active';
import { slide } from '../../ui/Appear';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/Head';
import { Note, Trouble } from '../../ui/PageScroll';
import { SwipeRow } from '../../ui/SwipeRow';
import { AgentRow } from './AgentRow';
import { useHomed } from './AgentsTab';

const RADIUS = 22;
const END = 24;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    list: { paddingHorizontal: 16, paddingTop: 4 },
    cell: { overflow: 'hidden', backgroundColor: t.surface },
    inner: { paddingHorizontal: 16 },
    first: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, paddingTop: 4 },
    last: { borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS, paddingBottom: 4 },
    foot: { gap: 12, paddingTop: 16 },
  });

export function Resting() {
  const t = useTheme();
  const s = useStyles(styles);
  const reduced = useReduced();
  const insets = useSafeAreaInsets();
  const { link, workspace } = useHere();
  const { resting } = useHomed();
  useSlow(useActive());
  const now = link.now();
  const gone = removable(resting);
  const render = useCallback(
    ({ item, index }: { item: AgentView; index: number }) => (
      <View style={[s.cell, index === 0 && s.first, index === resting.length - 1 && s.last]}>
        <SwipeRow action={alive(item) ? 'Stop' : 'Remove'} background={t.surface} enabled={!item.starting} run={() => workspace.send({ type: alive(item) ? 'stop' : 'remove', agent: item.id })}>
          <View style={s.inner}>
            <AgentRow card id={item.id} name={item.name} kind={item.kind} state="still" line={lineOf(item, now)} time={timeOf(item, now)} last={index === resting.length - 1} />
          </View>
        </SwipeRow>
      </View>
    ),
    [resting, now, s, t, workspace],
  );
  const removeAll = () => openConfirm(removeAllAsk(gone), () => gone.forEach(agent => workspace.send({ type: 'remove', agent: agent.id })));
  const idle = idleRunning(resting);
  const stopAll = () => openConfirm(stopAllAsk(idle), () => idle.forEach(agent => workspace.send({ type: 'stop', agent: agent.id })));
  const foot = resting.length ? (
    <View style={s.foot}>
      {gone.length ? <Button kind="danger" text={gone.length === 1 ? 'Remove the stopped one' : `Remove all ${gone.length}`} onPress={removeAll} /> : null}
      {idle.length ? <Button text={idle.length === 1 ? 'Stop the idle one' : `Stop all ${idle.length} idle`} onPress={stopAll} /> : null}
      <Note text={gone.length ? 'Swipe one to the left to remove only it.' : 'Swipe one to the left to stop only it.'} />
    </View>
  ) : undefined;
  return (
    <View style={s.view}>
      <PageHead title="Resting" line={`${resting.length} ${resting.length === 1 ? 'agent' : 'agents'}`} onBack={pop} />
      <Animated.FlatList data={resting} renderItem={render} keyExtractor={item => String(item.id)} contentContainerStyle={[s.list, { paddingBottom: insets.bottom + END }]} ListFooterComponent={foot} ListEmptyComponent={<Trouble text="No one is resting." />} itemLayoutAnimation={reduced ? undefined : slide} showsVerticalScrollIndicator={false} />
    </View>
  );
}
