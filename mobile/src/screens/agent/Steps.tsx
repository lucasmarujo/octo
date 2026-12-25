import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import type { Entry, Step } from '../../core/chat';
import { lineKind, stepEnd, stepTitle, unjoined } from '../../core/chat';
import type { SubagentView } from '../../core/protocol';
import { helperOf } from '../../core/talk';
import { mix } from '../../theme/color';
import { springTo } from '../../theme/motion';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Mark } from '../../ui/Brand';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Said } from './Said';

const GLYPH = 20;
const TURN = 16;
const SHOWN = 40;

const styles = (t: Theme) =>
  StyleSheet.create({
    steps: { gap: 10 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%' },
    lineText: { ...sans(15, 500, 20), color: t.textMuted, flexShrink: 1 },
    card: { borderRadius: 22, backgroundColor: t.surface, paddingVertical: 4, paddingHorizontal: 16 },
    divided: { borderBottomWidth: 1, borderBottomColor: t.border },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
    title: { ...sans(16, 400, 22), color: t.text, flex: 1, minWidth: 0 },
    end: { ...sans(15, 400, 20), color: t.textMuted, fontVariant: ['tabular-nums'] },
    body: { borderRadius: 14, backgroundColor: t.termBg, paddingVertical: 10, marginBottom: 12, overflow: 'hidden' },
    code: { ...mono(13, 400, 20), color: t.textMuted, paddingHorizontal: 12 },
    added: { color: t.done, backgroundColor: mix(t.done, 12) },
    removed: { color: t.lost, backgroundColor: mix(t.lost, 12) },
    inside: { gap: 16 },
  });

export function Turn({ open, size = TURN }: { open: boolean; size?: number }) {
  const t = useTheme();
  const reduced = useReduced();
  const at = useSharedValue(open ? 1 : 0);
  React.useEffect(() => {
    at.value = springTo(open ? 1 : 0, 'press', reduced);
  }, [at, open, reduced]);
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${at.value * 90}deg` }] }));
  return (
    <Animated.View style={turned}>
      <Icon name="next" size={size} color={t.textMuted} />
    </Animated.View>
  );
}

function Lines({ lines }: { lines: string[] }) {
  const s = useStyles(styles);
  return (
    <>
      {lines.slice(0, SHOWN).map((line, index) => {
        const kind = lineKind(line);
        return (
          <Text key={index} style={[s.code, kind === 'add' && s.added, kind === 'del' && s.removed]} numberOfLines={2}>
            {line || ' '}
          </Text>
        );
      })}
      {lines.length > SHOWN ? <Text style={s.code}>{`… ${lines.length - SHOWN} more`}</Text> : null}
    </>
  );
}

type RowProps = {
  step: Step;
  live: boolean;
  last: boolean;
  helper: SubagentView | null;
  onHelper?: (id: string) => void;
};

function StepRow({ step, live, last, helper, onHelper }: RowProps) {
  const t = useTheme();
  const s = useStyles(styles);
  const [open, setOpen] = useState(false);
  const failed = Boolean(step.outcome && step.outcome.failed);
  const changed = step.body.some(line => lineKind(line) !== 'ctx');
  const result = step.outcome && !changed ? step.outcome.body : [];
  const expandable = step.body.length + result.length > 0;
  const press = helper && helper.id && onHelper ? () => onHelper(helper.id!) : expandable ? () => setOpen(!open) : undefined;
  const title = unjoined(stepTitle(step));
  const end = stepEnd(step);
  const row = (
    <>
      {live ? <Mark size={GLYPH} turning /> : <Icon name={failed ? 'close' : step.outcome ? 'check' : 'dots'} size={GLYPH} color={failed ? t.lost : step.outcome ? t.done : t.textMuted} />}
      <Text style={s.title} numberOfLines={1}>
        {title}
      </Text>
      {end ? <Text style={[s.end, failed && { color: t.lost }]}>{end}</Text> : null}
      {helper && helper.id ? <Icon name="next" size={TURN} color={t.textMuted} /> : null}
    </>
  );
  return (
    <View style={last ? null : s.divided}>
      {press ? (
        <Press soft style={s.row} label={[title, end].filter(Boolean).join(', ')} expanded={open} onPress={press}>
          {row}
        </Press>
      ) : (
        <View style={s.row}>{row}</View>
      )}
      {open ? (
        <Appear style={s.body}>
          <Lines lines={step.body} />
          <Lines lines={result} />
        </Appear>
      ) : null}
    </View>
  );
}

type Props = {
  entry: Extract<Entry, { type: 'steps' | 'worked' }>;
  working: boolean;
  helpers: SubagentView[];
  onHelper?: (id: string) => void;
};

function StepCard({ steps, working, helpers, onHelper }: { steps: Step[] } & Omit<Props, 'entry'>) {
  const s = useStyles(styles);
  return (
    <View style={s.card}>
      {steps.map((step, index) => (
        <StepRow key={step.id} step={step} live={working && !step.outcome} last={index === steps.length - 1} helper={helperOf(step, helpers)} onHelper={onHelper} />
      ))}
    </View>
  );
}

export const Steps = React.memo(function Steps({ entry, working, helpers, onHelper }: Props) {
  const s = useStyles(styles);
  const [open, setOpen] = useState(false);
  const inside = () => {
    if (entry.type === 'steps') return <StepCard steps={entry.steps} working={working} helpers={helpers} onHelper={onHelper} />;
    const only = entry.entries.length === 1 && entry.entries[0].type === 'steps' ? entry.entries[0] : null;
    if (only) return <StepCard steps={only.steps} working={working} helpers={helpers} onHelper={onHelper} />;
    return (
      <View style={s.inside}>
        {entry.entries.map(item => {
          if (item.type === 'text') return <Said key={item.key} text={item.text} />;
          return item.type === 'steps' ? <Steps key={item.key} entry={item} working={working} helpers={helpers} onHelper={onHelper} /> : null;
        })}
      </View>
    );
  };
  return (
    <View style={s.steps}>
      <Press soft style={s.line} slop={10} label={entry.line} expanded={open} onPress={() => setOpen(!open)}>
        <Text style={s.lineText} numberOfLines={1}>
          {entry.line}
        </Text>
        <Turn open={open} />
      </Press>
      {open ? <Appear>{inside()}</Appear> : null}
    </View>
  );
});
