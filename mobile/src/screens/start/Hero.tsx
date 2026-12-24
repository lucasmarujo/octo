import type React from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans, tracking } from '../../theme/type';
import { Appear } from '../../ui/Appear';

type Props = {
  art: React.ReactNode;
  title: string;
  text: string;
  big?: boolean;
  children: React.ReactNode;
};

const TOP_SHARE = 0.096;
const STEP_MS = 60;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    hero: { flexGrow: 1, gap: 14, paddingHorizontal: 24, paddingBottom: 24 },
    art: { alignItems: 'flex-start', paddingBottom: 18 },
    title: { ...sans(40, 700, 44), ...tracking(40, -0.025), color: t.text },
    big: { ...sans(44, 700, 48), ...tracking(44, -0.025) },
    text: { ...sans(18, 400, 26), color: t.textMuted },
    actions: { gap: 10, paddingHorizontal: 20 },
  });

export function HeroIcon({ color, children }: { color: string; children: React.ReactNode }) {
  return <View style={[iconStyles.icon, { backgroundColor: color }]}>{children}</View>;
}

const iconStyles = StyleSheet.create({ icon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' } });

export function Hero({ art, title, text, big = false, children }: Props) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View style={s.view}>
      <ScrollView contentContainerStyle={[s.hero, { paddingTop: insets.top + height * TOP_SHARE }]} showsVerticalScrollIndicator={false}>
        <Appear style={s.art}>{art}</Appear>
        <Appear delay={STEP_MS}>
          <Text style={[s.title, big && s.big]} accessibilityRole="header">
            {title}
          </Text>
        </Appear>
        <Appear delay={STEP_MS * 2}>
          <Text style={s.text}>{text}</Text>
        </Appear>
      </ScrollView>
      <View style={[s.actions, { paddingBottom: insets.bottom + 22 }]}>{children}</View>
    </View>
  );
}
