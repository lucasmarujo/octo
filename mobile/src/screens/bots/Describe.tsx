import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { canDescribe, MAX_SENTENCE } from '../../core/bots';
import { pop } from '../../core/nav';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { draftAgent, openDraft } from '../../sheets/AddBot';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/Head';
import { useLiftStyle } from '../../ui/lift';

const REST = 14;
const EXAMPLE = 'Every Friday, tell me what my team shipped this week';

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    scroll: { flex: 1 },
    body: { gap: 14, paddingVertical: 12, paddingHorizontal: 24 },
    input: { ...sans(26, 500, 34), ...tracking(26, -0.01), color: t.text, padding: 0, paddingTop: 0, textAlignVertical: 'top' },
    problem: { ...sans(16, 400, 22), color: t.lost },
    foot: { paddingTop: 12, paddingHorizontal: 16 },
    busy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 56 },
    busyText: { ...sans(17, 500, 22), color: t.text },
  });

export function Describe() {
  const t = useTheme();
  const s = useStyles(styles);
  const scope = useHere();
  const feed = scope.bots;
  const { draft, drafting, draftProblem } = useStore(feed.store);
  const live = useSelect(scope.link.store, state => state.phase === 'live');
  const [text, setText] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const lift = useLiftStyle(REST);
  const folder = scope.workspace.currentWhere();

  useEffect(() => {
    feed.clearDraft();
    return () => {
      if (feed.store.get().drafting && !feed.store.get().installing) feed.clearDraft();
    };
  }, [feed]);
  useEffect(() => {
    if (draft) openDraft(scope);
  }, [draft]);

  const make = () => {
    input.current?.blur();
    feed.describe(text.trim(), folder, draftAgent(scope));
  };
  return (
    <View style={s.view}>
      <PageHead title="What should it do?" close onBack={pop} />
      <ScrollView style={s.scroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <TextInput ref={input} style={s.input} value={text} onChangeText={setText} autoFocus multiline scrollEnabled={false} editable={!drafting} maxLength={MAX_SENTENCE} placeholder={EXAMPLE} placeholderTextColor={t.textFaint} selectionColor={t.accent} cursorColor={t.accent} keyboardAppearance={t.light ? 'light' : 'dark'} accessibilityLabel="What should it do?" />
        {draftProblem ? <Text style={s.problem}>Could not make it this time. Say it another way, or try again.</Text> : null}
      </ScrollView>
      <Animated.View style={[s.foot, lift]}>
        {drafting ? (
          <Appear style={s.busy}>
            <Mark size={22} turning />
            <Text style={s.busyText}>Making your bot</Text>
          </Appear>
        ) : (
          <Button kind="primary" text="Make this bot" disabled={!live || !canDescribe(text, folder, drafting)} onPress={make} />
        )}
      </Animated.View>
    </View>
  );
}
