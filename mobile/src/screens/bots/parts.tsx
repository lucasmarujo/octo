import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { BotsScreen, RunLine } from '../../core/bots';
import { botMood } from '../../core/bots';
import type { BotView, GroupView } from '../../core/protocol';
import { groupFace } from '../../core/groups';
import { useHere, usePhase } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Mascot } from '../../ui/Mascot';

const FACE = 48;
const TEAM_FACE = 23;
const TEAM_GAP = 2;

const styles = (t: Theme) =>
  StyleSheet.create({
    team: { width: FACE, height: FACE, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: TEAM_GAP },
    more: { ...sans(13, 600, 17), color: t.textMuted },
  });

export function lineColor(t: Theme, tone: RunLine['tone']): string {
  return { accent: t.accent, done: t.done, waiting: t.waiting, lost: t.lost, muted: t.textMuted }[tone];
}

export function useBots(screen: BotsScreen, id: number | null = null): void {
  const { bots } = useHere();
  const active = useActive();
  const phase = usePhase();
  useEffect(() => {
    if (!active || phase !== 'live') return;
    if (screen === 'group' && id !== null) bots.openGroup(id);
    else bots.open(screen, id);
  }, [bots, active, phase, screen, id]);
  useEffect(
    () => () => {
      const state = bots.store.get();
      const shown = screen === 'group' ? state.selectedGroup : state.selected;
      if (state.screen === screen && shown === id) bots.close();
    },
    [bots, screen, id],
  );
}

export function useKept<T>(value: T | null): T | null {
  const last = useRef<T | null>(value);
  if (value !== null) last.current = value;
  return last.current;
}

export function Face({ bot, now, size = FACE }: { bot: BotView; now: number; size?: number }) {
  return <Mascot bot={bot} mood={botMood(bot, now)} size={size} />;
}

export function TeamFace({ group, bots, now }: { group: GroupView; bots: BotView[]; now: number }) {
  const s = useStyles(styles);
  const { ids, more } = groupFace(group.members);
  return (
    <View style={s.team}>
      {ids.map(id => {
        const bot = bots.find(item => item.id === id);
        return bot ? <Face key={id} bot={bot} now={now} size={TEAM_FACE} /> : null;
      })}
      {more ? <Text style={s.more}>{`+${more}`}</Text> : null}
    </View>
  );
}
