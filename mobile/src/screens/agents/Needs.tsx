import React from 'react';
import type { GestureResponderEvent } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import type { Question } from '../../core/asking';
import { simple, wants } from '../../core/asking';
import { nameColor } from '../../core/bots';
import type { FlowAsk } from '../../core/flows';
import { flowChoices, flowLine } from '../../core/flows';
import type { Need } from '../../core/home';
import { age, NEEDS_OPEN } from '../../core/home';
import type { Origin } from '../../core/nav';
import { push } from '../../core/nav';
import type { AgentView } from '../../core/protocol';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { AgentMark } from '../../ui/AgentMark';
import { Appear } from '../../ui/Appear';
import { Brand } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Mascot } from '../../ui/Mascot';
import { originOf } from '../../ui/origin';
import { Press } from '../../ui/Press';

type Props = {
  needs: Need[];
  questions: ReadonlyMap<number, Question>;
  now: number;
};

type CardProps = {
  mark: React.ReactNode;
  title: string;
  line: string;
  time?: string;
  action?: string;
  open?: (from: Origin | null) => void;
  children?: React.ReactNode;
};

const HEIGHT = 74;
const ART = 40;
const GLYPH = 20;

const styles = (t: Theme) =>
  StyleSheet.create({
    list: { gap: 10, paddingHorizontal: 16 },
    card: { gap: 14, padding: 16, borderRadius: 22, backgroundColor: t.surface },
    top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    words: { flex: 1, minWidth: 0, gap: 2 },
    title: { ...sans(17, 600, 22), color: t.text },
    line: { ...sans(15, 400, 20), color: t.textMuted },
    time: { ...sans(15, 500, 20), color: t.waiting, fontVariant: ['tabular-nums'] },
    pill: { height: 40, borderRadius: 20, paddingHorizontal: 18, backgroundColor: t.surfaceRaised, justifyContent: 'center' },
    pillText: { ...sans(15, 600, 20), color: t.text },
    flow: { width: ART, height: ART, borderRadius: ART / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceRaised },
    buttons: { flexDirection: 'row', gap: 10 },
  });

function NeedCard({ mark, title, line, time, action, open, children }: CardProps) {
  const s = useStyles(styles);
  const press = (event: GestureResponderEvent) => open?.(originOf(event, HEIGHT));
  return (
    <View style={s.card}>
      <Press soft style={s.top} label={[title, line, time, action].filter(Boolean).join(', ')} disabled={!open} onPress={press}>
        {mark}
        <View style={s.words}>
          <Text style={s.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={s.line} numberOfLines={children ? 2 : 1}>
            {line}
          </Text>
        </View>
        {time ? <Text style={s.time}>{time}</Text> : null}
        {action ? (
          <View style={s.pill}>
            <Text style={s.pillText}>{action}</Text>
          </View>
        ) : null}
      </Press>
      {children}
    </View>
  );
}

function AgentNeed({ agent, question, tight, now }: { agent: AgentView; question: Question | undefined; tight: boolean; now: number }) {
  const s = useStyles(styles);
  const { workspace } = useHere();
  const quick = !tight && simple(question);
  const open = (from: Origin | null) => push({ name: 'agent', agent: agent.id }, from);
  return (
    <NeedCard
      mark={<AgentMark kind={agent.kind} state="waiting" on="surface" />}
      title={agent.name}
      line={wants(question, agent)}
      time={quick ? age(agent.stateSince, now) : undefined}
      action={quick ? undefined : question && !simple(question) ? 'Answer' : 'See'}
      open={open}>
      {quick && question && question.allow && question.deny ? (
        <View style={s.buttons}>
          <Button size="medium" grow text="Deny" label={`Deny, ${agent.name}`} onPress={() => workspace.answerFrom(agent, question, question.deny!)} />
          <Button size="medium" grow kind="primary" text="Allow" label={`Allow, ${agent.name}`} onPress={() => workspace.answerFrom(agent, question, question.allow!)} />
        </View>
      ) : null}
    </NeedCard>
  );
}

function FlowNeed({ ask }: { ask: FlowAsk }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { flows } = useHere();
  const { no, yes } = flowChoices(ask);
  return (
    <NeedCard
      mark={
        <View style={s.flow}>
          <Icon name="branch" size={GLYPH} color={t.waiting} />
        </View>
      }
      title={ask.name}
      line={flowLine(ask)}>
      <View style={s.buttons}>
        <Button size="medium" grow text={no} label={`${no}, ${ask.name}`} onPress={() => flows.answer(ask, false)} />
        <Button size="medium" grow kind="primary" text={yes} label={`${yes}, ${ask.name}`} onPress={() => flows.answer(ask, true)} />
      </View>
    </NeedCard>
  );
}

export function Needs({ needs, questions, now }: Props) {
  const s = useStyles(styles);
  const tight = needs.length > NEEDS_OPEN;
  return (
    <View style={s.list}>
      {needs.map(need => (
        <Appear key={need.key} shrink>
          {need.type === 'agent' ? <AgentNeed agent={need.agent} question={questions.get(need.agent.id)} tight={tight} now={now} /> : null}
          {need.type === 'flow' ? <FlowNeed ask={need.ask} /> : null}
          {need.type === 'octo' ? <NeedCard mark={<Brand mood="needs" size={ART} />} title="Octo" line={need.count === 1 ? '1 answer to check' : `${need.count} answers to check`} action="Check" open={from => push({ name: 'answers' }, from)} /> : null}
          {need.type === 'bot' ? (
            <NeedCard mark={<Mascot bot={{ id: need.bot.id, avatarSeed: need.bot.avatarSeed, avatarColor: nameColor(need.bot) }} mood="waiting" size={ART} />} title={need.bot.name} line="Bot wants your OK" action="See" open={from => push({ name: 'botAsk', bot: need.bot.id }, from)} />
          ) : null}
        </Appear>
      ))}
    </View>
  );
}
