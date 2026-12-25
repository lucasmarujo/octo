import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, SlideOutDown } from 'react-native-reanimated';

import type { AskOption, Question, Reply } from '../../core/asking';
import { simple } from '../../core/asking';
import { lineKind } from '../../core/chat';
import { SPRINGS } from '../../theme/motion';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans, tracking } from '../../theme/type';
import { useLiftStyle } from '../../ui/lift';
import { Button } from '../../ui/Button';
import { Composer } from '../../ui/Composer';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';

type Props = {
  question: Question;
  answered: boolean;
  onAnswer: (reply: Reply) => void;
};

const BODY_LINES = 60;
const REMOVED = /^-/;
const REST = 12;
const TALLEST = 0.66;

const styles = (t: Theme) =>
  StyleSheet.create({
    panel: { borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: t.surface, maxHeight: '100%', flexShrink: 1 },
    content: { gap: 16, paddingTop: 20, paddingHorizontal: 20 },
    write: { paddingTop: 16, paddingHorizontal: 20 },
    words: { gap: 4 },
    title: { ...sans(24, 700, 30), ...tracking(24, -0.01), color: t.text },
    text: { ...sans(16, 400, 22), color: t.textMuted },
    body: { borderRadius: 18, backgroundColor: t.termBg, maxHeight: 220 },
    bodyInner: { paddingVertical: 12, paddingHorizontal: 16 },
    line: { ...mono(14, 400, 22), color: t.termFg },
    added: { color: t.done },
    removed: { color: t.lost },
    buttons: { gap: 10 },
    pair: { flexDirection: 'row', gap: 10 },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: t.surfaceRaised },
    optionWords: { flex: 1, minWidth: 0 },
    optionTitle: { ...sans(17, 600, 22), color: t.text },
    optionText: { ...sans(15, 400, 20), color: t.textMuted },
    gone: { opacity: 0.4 },
  });

function shownLine(line: string): string {
  return line.replace(REMOVED, '−') || ' ';
}

function Body({ lines }: { lines: string[] }) {
  const s = useStyles(styles);
  if (!lines.some(line => line.trim())) return null;
  return (
    <ScrollView style={s.body} contentContainerStyle={s.bodyInner} nestedScrollEnabled showsVerticalScrollIndicator={false}>
      {lines.slice(0, BODY_LINES).map((line, index) => {
        const kind = lineKind(line);
        return (
          <Text key={index} style={[s.line, kind === 'add' && s.added, kind === 'del' && s.removed]}>
            {shownLine(line)}
          </Text>
        );
      })}
    </ScrollView>
  );
}

function Option({ option, onPress }: { option: AskOption; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  return (
    <Press soft style={s.option} label={[option.label, option.detail].filter(Boolean).join(', ')} onPress={onPress}>
      <View style={s.optionWords}>
        <Text style={s.optionTitle} numberOfLines={3}>
          {option.label}
        </Text>
        {option.detail ? (
          <Text style={s.optionText} numberOfLines={3}>
            {option.detail}
          </Text>
        ) : null}
      </View>
      <Icon name="next" size={18} color={t.textMuted} />
    </Press>
  );
}

export function Panel({ question, answered, onAnswer }: Props) {
  const s = useStyles(styles);
  const reduced = useReduced();
  const lift = useLiftStyle(REST);
  const { height } = useWindowDimensions();
  const quick = simple(question);
  const reply = (option: AskOption) => onAnswer({ option: option.key });
  const wrote = (text: string) => {
    onAnswer({ text: text.trim() });
    return true;
  };
  return (
    <Animated.View
      style={s.panel}
      entering={reduced ? undefined : SlideInDown.springify().duration(SPRINGS.sheet.duration as number).dampingRatio(1)}
      exiting={reduced ? undefined : SlideOutDown.duration(SPRINGS.press.duration as number)}
      accessibilityViewIsModal={false}
      accessibilityLiveRegion="polite">
      <Animated.View style={[{ flexShrink: 1 }, lift]}>
        <ScrollView style={{ flexShrink: 1, maxHeight: height * TALLEST }} contentContainerStyle={[s.content, answered && s.gone]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} pointerEvents={answered ? 'none' : 'auto'} bounces={false}>
          <View style={s.words}>
            <Text style={s.title} accessibilityRole="header">
              {question.title}
            </Text>
            {question.text ? <Text style={s.text}>{question.text}</Text> : null}
          </View>
          <Body lines={question.body} />
          {quick ? (
            <View style={s.buttons}>
              <View style={s.pair}>
                <Button grow text="Deny" onPress={() => reply(question.deny!)} />
                <Button grow kind="primary" text="Allow" onPress={() => reply(question.allow!)} />
              </View>
              {question.always ? <Button text={question.always.label.length > 34 ? 'Always allow this' : question.always.label} label={question.always.label} onPress={() => reply(question.always!)} /> : null}
            </View>
          ) : (
            <View style={s.buttons}>
              {question.options.map(option => (
                <Option key={option.key} option={option} onPress={() => reply(option)} />
              ))}
            </View>
          )}
        </ScrollView>
        {question.writes ? (
          <View style={[s.write, answered && s.gone]} pointerEvents={answered ? 'none' : 'auto'}>
            <Composer outlined placeholder={quick ? 'Or say what to do instead' : 'Or write your answer'} onSend={wrote} />
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

export function MenuPanel({ onTerminal }: { onTerminal: () => void }) {
  const s = useStyles(styles);
  const reduced = useReduced();
  const lift = useLiftStyle(REST);
  return (
    <Animated.View style={[s.panel, lift]} entering={reduced ? undefined : FadeIn}>
      <View style={s.content}>
        <View style={s.words}>
          <Text style={s.title}>It is waiting for you</Text>
          <Text style={s.text}>This one can only be answered in the terminal.</Text>
        </View>
        <Button kind="primary" text="Open the terminal" onPress={onTerminal} />
      </View>
    </Animated.View>
  );
}
