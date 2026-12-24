import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { MascotBot, MascotMood } from '../../core/mascot';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Bones } from '../../ui/Bones';
import type { ComposerHandle } from '../../ui/Composer';
import { Composer } from '../../ui/Composer';
import { useLiftStyle } from '../../ui/lift';
import { Mascot } from '../../ui/Mascot';
import { Selectable } from '../../ui/Selectable';
import { Said } from '../agent/Said';

const FACE = 36;
const REST = 8;

const styles = (t: Theme) =>
  StyleSheet.create({
    list: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 12 },
    item: { paddingTop: 20 },
    mine: { alignSelf: 'flex-end', maxWidth: '84%', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: t.surfaceRaised, borderRadius: 22, borderBottomRightRadius: 6 },
    mineText: { ...sans(17, 400, 24), color: t.text },
    theirs: { flexDirection: 'row', gap: 12 },
    words: { flex: 1, minWidth: 0, gap: 2 },
    name: { ...sans(15, 600, 20), color: t.text },
    muted: { ...sans(17, 400, 25), color: t.textMuted },
    failed: { ...sans(17, 400, 25), color: t.lost },
    note: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center' },
    empty: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, gap: 6 },
    emptyTitle: { ...sans(24, 700, 30), color: t.text },
    emptyText: { ...sans(17, 400, 24), color: t.textMuted },
    dock: { gap: 12, paddingTop: 12, paddingHorizontal: 16 },
    loading: { flex: 1 },
  });

export function Mine({ children }: { children: React.ReactNode }) {
  const s = useStyles(styles);
  return (
    <View style={s.mine}>
      <Selectable style={s.mineText}>{children}</Selectable>
    </View>
  );
}

export function Between({ text }: { text: string }) {
  const s = useStyles(styles);
  return <Text style={s.note}>{text}</Text>;
}

export function Theirs({ bot, name, mood, text, state, arrive }: { bot: MascotBot; name: string; mood: MascotMood; text: string; state: 'said' | 'busy' | 'failed'; arrive: boolean }) {
  const s = useStyles(styles);
  return (
    <View style={s.theirs}>
      <Mascot bot={bot} mood={mood} size={FACE} />
      <View style={s.words}>
        <Text style={s.name}>{name}</Text>
        {state === 'said' ? <Said text={text} arrive={arrive} /> : <Text style={state === 'failed' ? s.failed : s.muted}>{text}</Text>}
      </View>
    </View>
  );
}

type Props<T> = {
  messages: T[] | null;
  draw: (message: T, newest: boolean) => React.ReactNode;
  keyOf: (message: T, index: number) => string;
  title: string;
  text: string;
  placeholder: string;
  disabled: boolean;
  onSend: (text: string) => boolean;
  onText?: (text: string) => void;
  above?: React.ReactNode;
  box?: React.Ref<ComposerHandle>;
};

export function Room<T>({ messages, draw, keyOf, title, text, placeholder, disabled, onSend, onText, above, box }: Props<T>) {
  const s = useStyles(styles);
  const lift = useLiftStyle(REST);
  const list = React.useMemo(() => (messages || []).map((message, index) => ({ message, key: keyOf(message, index) })).reverse(), [messages, keyOf]);
  return (
    <>
      {!messages ? (
        <View style={s.loading}>
          <Bones />
        </View>
      ) : list.length ? (
        <FlatList inverted style={s.list} contentContainerStyle={s.content} data={list} renderItem={({ item, index }) => <View style={s.item}>{draw(item.message, index === 0)}</View>} keyExtractor={item => item.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} />
      ) : (
        <View style={s.empty}>
          <Text style={s.emptyTitle}>{title}</Text>
          <Text style={s.emptyText}>{text}</Text>
        </View>
      )}
      <Animated.View style={[s.dock, lift]}>
        {above}
        <Composer ref={box} placeholder={placeholder} disabled={disabled} onSend={onSend} onText={onText} />
      </Animated.View>
    </>
  );
}
