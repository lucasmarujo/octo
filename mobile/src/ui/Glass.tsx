import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeContext';

export const LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

type Props = {
  solid: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export function Glass({ solid, style, children }: Props) {
  const t = useTheme();
  return (
    <View style={[style, { backgroundColor: solid }]}>
      {LIQUID_GLASS ? <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, styles.under]} glassEffectStyle="clear" colorScheme={t.light ? 'light' : 'dark'} /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ under: { borderRadius: 28 } });
