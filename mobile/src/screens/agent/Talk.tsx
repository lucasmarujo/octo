import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { useSecond } from '../../core/clock';
import type { Block, Entry } from '../../core/chat';
import { entries, spoken } from '../../core/chat';
import type { SubagentView } from '../../core/protocol';
import type { LiveLine } from '../../core/talk';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Mark } from '../../ui/Brand';
import { Selectable } from '../../ui/Selectable';
import { Said } from './Said';
import { Steps } from './Steps';

type Props = {
  blocks: Block[];
  heard: boolean;
  working: boolean;
  helpers: SubagentView[];
  above?: React.ReactNode;
  below?: React.ReactNode;
  loading: boolean;
  onEarlier: () => void;
  onHelper?: (id: string) => void;
};

const GAP = 20;
const MARK = 22;
const NEAR = 0.6;
const STICK = 80;
const SETTLE_MS = 700;
const KEEP = { minIndexForVisible: 0, autoscrollToTopThreshold: STICK };
const NO_HELPERS: SubagentView[] = [];

const styles = (t: Theme) =>
  StyleSheet.create({
    list: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 20 },
    item: { paddingTop: GAP },
    first: { paddingTop: 12 },
    user: { alignSelf: 'flex-end', maxWidth: '84%', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: t.surfaceRaised, borderRadius: 22, borderBottomRightRadius: 6 },
    userText: { ...sans(17, 400, 24), color: t.text },
    interrupted: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center' },
    below: { gap: GAP, paddingTop: GAP, paddingBottom: 8 },
    live: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    liveText: { ...sans(16, 500, 22), color: t.text, flex: 1, minWidth: 0 },
    liveTime: { ...sans(15, 400, 20), color: t.textMuted, fontVariant: ['tabular-nums'] },
    loading: { paddingVertical: 14 },
  });

export function UserSaid({ text }: { text: string }) {
  const s = useStyles(styles);
  return (
    <View style={s.user}>
      <Selectable style={s.userText}>{text}</Selectable>
    </View>
  );
}

export function LiveRow({ line, now }: { line: LiveLine; now: () => number }) {
  const s = useStyles(styles);
  useSecond(useActive());
  const time = line.since ? spoken(Math.max(0, now() - line.since)) : '';
  return (
    <View style={s.live} accessibilityLabel={`${line.text}, ${time}`} accessible>
      <Mark size={MARK} turning />
      <Text style={s.liveText} numberOfLines={1}>
        {line.text}
      </Text>
      <Text style={s.liveTime}>{time}</Text>
    </View>
  );
}

export function Talk({ blocks, heard, working, helpers, above, below, loading, onEarlier, onHelper }: Props) {
  const t = useTheme();
  const s = useStyles(styles);
  const known = useRef<Set<string> | null>(null);
  const list = useMemo(() => entries(blocks, working).reverse(), [blocks, working]);
  if (heard && known.current === null) known.current = new Set(list.map(entry => entry.key));
  const seen = known.current;
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!heard) return undefined;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [heard]);
  const top = list.length ? list[list.length - 1].key : null;

  const render = useCallback(
    ({ item }: { item: Entry }) => {
      const place = [s.item, item.key === top && !above && s.first];
      if (item.type === 'user') {
        return (
          <View style={place}>
            <UserSaid text={item.text} />
          </View>
        );
      }
      if (item.type === 'interrupted') return <Text style={[place, s.interrupted]}>You interrupted it here.</Text>;
      if (item.type === 'text') {
        return (
          <View style={place}>
            <Said text={item.text} arrive={item.last && seen !== null && !seen.has(item.key)} />
          </View>
        );
      }
      return (
        <View style={place}>
          <Steps entry={item} working={working} helpers={helpers.length ? helpers : NO_HELPERS} onHelper={onHelper} />
        </View>
      );
    },
    [s, top, above, seen, working, helpers, onHelper],
  );

  return (
    <FlatList
      inverted
      style={s.list}
      contentContainerStyle={s.content}
      data={list}
      renderItem={render}
      keyExtractor={entry => entry.key}
      ListHeaderComponent={<View style={s.below}>{below}</View>}
      ListFooterComponent={
        <>
          {above}
          {loading ? <ActivityIndicator style={s.loading} color={t.textMuted} /> : null}
        </>
      }
      onEndReached={onEarlier}
      onEndReachedThreshold={NEAR}
      maintainVisibleContentPosition={settled ? KEEP : undefined}
      initialNumToRender={12}
      windowSize={9}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      accessibilityLabel="conversation"
    />
  );
}
