import type React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pop } from '../core/nav';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Button } from './Button';
import type { HeadAction } from './Head';
import { PageHead } from './Head';

type Props = {
  title: string;
  line?: string;
  close?: boolean;
  action?: HeadAction;
  foot?: React.ReactNode;
  children: React.ReactNode;
};

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    scroll: { flex: 1 },
    body: { gap: 12, paddingVertical: 4, paddingHorizontal: 16 },
    note: { ...sans(15, 400, 20), color: t.textMuted, paddingHorizontal: 4 },
    state: { gap: 16, paddingTop: 24 },
    stateText: { ...sans(17, 400, 24), color: t.textMuted, textAlign: 'center' },
    foot: { gap: 10, paddingTop: 12, paddingHorizontal: 16 },
  });

const END = 24;
const FOOT_END = 12;

export function PageScroll({ title, line, close, action, foot, children }: Props) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  return (
    <View style={s.view}>
      <PageHead title={title} line={line} close={close} action={action} onBack={pop} />
      <ScrollView style={s.scroll} contentContainerStyle={[s.body, { paddingBottom: foot ? END : insets.bottom + END }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {foot ? <View style={[s.foot, { paddingBottom: insets.bottom + FOOT_END }]}>{foot}</View> : null}
    </View>
  );
}

export function Note({ text }: { text: string }) {
  const s = useStyles(styles);
  return <Text style={s.note}>{text}</Text>;
}

export function Trouble({ text, retry }: { text: string; retry?: () => void }) {
  const s = useStyles(styles);
  return (
    <View style={s.state}>
      <Text style={s.stateText}>{text}</Text>
      {retry ? <Button text="Try again" onPress={retry} /> : null}
    </View>
  );
}
