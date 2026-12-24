import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { sans, tracking } from '../theme/type';
import type { IconName } from './Icon';
import { Press } from './Press';
import { Round } from './Round';

export type HeadAction = {
  icon: IconName;
  label: string;
  run: () => void;
  tone?: 'raised' | 'accent';
  disabled?: boolean;
};

type Props = {
  title?: string;
  line?: string | null;
  lineColor?: string;
  close?: boolean;
  onBack: () => void;
  action?: HeadAction;
  children?: React.ReactNode;
};

type BigProps = {
  title: string;
  text?: string | null;
  above?: React.ReactNode;
  right?: React.ReactNode;
  tight?: boolean;
};

const CLOSE_GLYPH = 20;

const styles = (t: Theme) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12, flexShrink: 0 },
    middle: { flex: 1, minWidth: 0, alignItems: 'center' },
    title: { ...sans(17, 600, 22), color: t.text },
    line: { ...sans(15, 400, 20), color: t.textMuted },
    spacer: { width: 44, height: 44 },
    big: { paddingHorizontal: 20, paddingBottom: 18 },
    tight: { paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    bigTitle: { ...sans(34, 700, 42), ...tracking(34, -0.02), color: t.text, flex: 1 },
    bigText: { ...sans(17, 400, 24), color: t.textMuted },
  });

export const TOP_GAP = 4;

export function PageHead({ title, line, lineColor, close = false, onBack, action, children }: Props) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.head, { paddingTop: insets.top + TOP_GAP }]}>
      <Round icon={close ? 'close' : 'back'} glyph={close ? CLOSE_GLYPH : undefined} label={close ? 'close' : 'back'} onPress={onBack} />
      {children || (
        <View style={s.middle} accessibilityRole="header">
          {title ? (
            <Text style={s.title} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {line ? (
            <Text style={[s.line, lineColor ? { color: lineColor } : null]} numberOfLines={1}>
              {line}
            </Text>
          ) : null}
        </View>
      )}
      {action ? <Round icon={action.icon} label={action.label} tone={action.tone} disabled={action.disabled} onPress={action.run} /> : children ? null : <View style={s.spacer} />}
    </View>
  );
}

export function BigHead({ title, text, above, right, tight = false }: BigProps) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.big, tight && s.tight, { paddingTop: insets.top + TOP_GAP }]}>
      {above}
      <View style={s.row}>
        <Text style={s.bigTitle} accessibilityRole="header" adjustsFontSizeToFit numberOfLines={2} minimumFontScale={0.7}>
          {title}
        </Text>
        {right}
      </View>
      {text ? <Text style={s.bigText}>{text}</Text> : null}
    </View>
  );
}

export function SectionHead({ title, note, onPress, inset = false }: { title: string; note?: string; onPress?: () => void; inset?: boolean }) {
  const s = useStyles(sectionStyles);
  const row = (
    <>
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      {note ? <Text style={s.note}>{note}</Text> : null}
    </>
  );
  if (!onPress) return <View style={[s.section, inset && s.inset]}>{row}</View>;
  return (
    <Press soft style={[s.section, inset && s.inset]} label={note ? `${title}, ${note}` : title} onPress={onPress}>
      {row}
    </Press>
  );
}

const sectionStyles = (t: Theme) =>
  StyleSheet.create({
    section: { flexDirection: 'row', alignItems: 'center', paddingTop: 26, paddingHorizontal: 20, paddingBottom: 4 },
    inset: { paddingTop: 14, paddingHorizontal: 4 },
    title: { ...sans(15, 600, 20), color: t.text, flex: 1 },
    note: { ...sans(15, 400, 20), color: t.textMuted },
  });
