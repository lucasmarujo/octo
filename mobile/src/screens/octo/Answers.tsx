import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight, SlideOutLeft } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { buzz } from '../../core/haptics';
import { pop, push, write } from '../../core/nav';
import { answerMessage, rememberText, suggestionAnswer, suggestionText } from '../../core/octo';
import type { Decision, OrchestratorAnswerMsg } from '../../core/protocol';
import { useSelect } from '../../core/store';
import { useHere } from '../../shell/Here';
import { kindColor } from '../../theme/kinds';
import { REDUCED_MS, SPRINGS } from '../../theme/motion';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans, tracking } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { ProviderMark } from '../../ui/ProviderMark';

const NO_DECISIONS: Decision[] = [];
const PAGE_MS = SPRINGS.page.duration as number;
const GONE_MS = 220;
const LEAVE_AFTER_MS = 900;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    stage: { flex: 1, overflow: 'hidden' },
    card: { flex: 1 },
    body: { gap: 24, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
    block: { gap: 8 },
    from: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    fromText: { ...sans(15, 500, 20), color: t.textMuted, flex: 1 },
    mark: mono(15),
    question: { ...sans(28, 700, 35), ...tracking(28, -0.015), color: t.text },
    context: { borderRadius: 18, backgroundColor: t.termBg, paddingVertical: 12, paddingHorizontal: 16 },
    line: { ...mono(13, 400, 20), color: t.termFg },
    says: { borderRadius: 22, backgroundColor: t.surface, padding: 18, gap: 10 },
    saysText: { ...sans(18, 400, 26), color: t.text },
    note: { ...sans(15, 400, 20), color: t.textMuted },
    actions: { gap: 10, paddingHorizontal: 20 },
    pair: { flexDirection: 'row', gap: 10 },
    open: { alignItems: 'center', paddingVertical: 8 },
    openText: { ...sans(16, 500, 20), color: t.textMuted },
    done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 80 },
    doneText: { ...sans(24, 700, 30), color: t.text },
  });

function One({ decision }: { decision: Decision }) {
  const s = useStyles(styles);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { workspace } = useHere();
  const suggestion = suggestionText(decision.suggestion);
  const send = (message: OrchestratorAnswerMsg | null) => {
    if (!message) return;
    buzz('done');
    workspace.octo.answer(message);
  };
  const mine = () =>
    write({
      title: 'Your answer',
      line: `to ${decision.name}`,
      about: decision.question,
      long: true,
      initial: decision.suggestion?.text || '',
      toggle: { text: 'Do the same next time', on: false },
      done: (text, again) => send(answerMessage(decision.id, 'text', { text, remember: again ? rememberText(decision.question, text) : '' })),
    });
  const skip = () => workspace.octo.answer(answerMessage(decision.id, 'dismiss'));
  const allow = () => send(answerMessage(decision.id, 'allow'));
  const why = decision.problem ? `Octo could not decide this one. ${decision.problem}` : decision.suggestion?.reason || '';
  return (
    <>
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <View style={s.block}>
          <View style={s.from}>
            <ProviderMark kind={decision.kind} size={18} style={[s.mark, { color: kindColor(t, decision.kind) }]} />
            <Text style={s.fromText} numberOfLines={1}>{`${decision.name} asks`}</Text>
          </View>
          <Text style={s.question} accessibilityRole="header" selectable>
            {decision.question}
          </Text>
        </View>
        {decision.tool || decision.context.length ? (
          <View style={s.context}>
            {decision.tool ? <Text style={s.line} numberOfLines={6}>{`${decision.tool.name} ${decision.tool.detail}`.trim()}</Text> : null}
            {decision.context.map((line, index) => (
              <Text key={index} style={[s.line, decision.tool ? { color: t.textMuted } : null]} numberOfLines={2}>
                {line || ' '}
              </Text>
            ))}
          </View>
        ) : null}
        {suggestion ? (
          <View style={s.says}>
            <View style={s.from}>
              <Mark size={20} />
              <Text style={s.fromText}>Octo would say</Text>
            </View>
            <Text style={s.saysText}>{suggestion}</Text>
          </View>
        ) : null}
        {why ? <Text style={s.note}>{why}</Text> : null}
      </ScrollView>
      <View style={[s.actions, { paddingBottom: insets.bottom + 8 }]}>
        {suggestion ? <Button kind="primary" text="Send this answer" onPress={() => send(suggestionAnswer(decision, null, ''))} /> : <Button kind="primary" text={decision.tool ? 'Allow it' : 'Write mine'} onPress={decision.tool ? allow : mine} />}
        <View style={s.pair}>
          {suggestion && decision.tool ? <Button grow text="Allow it" onPress={allow} /> : null}
          {suggestion || decision.tool ? <Button grow text="Write mine" onPress={mine} /> : null}
          <Button grow text="Skip" onPress={skip} />
        </View>
        <Press soft style={s.open} label="Open the agent" onPress={() => push({ name: 'agent', agent: decision.agent })}>
          <Text style={s.openText}>Open the agent</Text>
        </Press>
      </View>
    </>
  );
}

export function Answers() {
  const s = useStyles(styles);
  const t = useTheme();
  const reduced = useReduced();
  const active = useActive();
  const { workspace } = useHere();
  const list = useSelect(workspace.octo.view, view => (view ? view.decisions : NO_DECISIONS));
  const needs = list.filter(decision => decision.status === 'needsYou');
  const seen = useRef(new Set<number>());
  needs.forEach(decision => seen.current.add(decision.id));
  const total = seen.current.size;
  const current = needs[0] || null;

  useEffect(() => {
    if (current || !active) return undefined;
    const timer = setTimeout(pop, LEAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [current, active]);

  return (
    <View style={s.view}>
      <PageHead title="Answers to check" line={current ? `${total - needs.length + 1} of ${total}` : undefined} onBack={pop} />
      <View style={s.stage}>
        {current ? (
          <Animated.View key={current.id} style={s.card} entering={reduced ? FadeIn.duration(REDUCED_MS) : SlideInRight.duration(PAGE_MS)} exiting={reduced ? FadeOut.duration(REDUCED_MS) : SlideOutLeft.duration(GONE_MS)}>
            <One decision={current} />
          </Animated.View>
        ) : (
          <Animated.View style={s.done} entering={FadeIn.duration(REDUCED_MS)}>
            <Icon name="check" size={48} color={t.done} />
            <Text style={s.doneText}>All answered</Text>
          </Animated.View>
        )}
      </View>
    </View>
  );
}
