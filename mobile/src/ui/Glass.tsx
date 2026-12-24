import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Platform, View } from 'react-native';

import { useTheme } from '../theme/ThemeContext';

export const LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

type Props = {
  solid: string;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export function Glass({ solid, interactive = false, style, children }: Props) {
  const t = useTheme();
  if (!LIQUID_GLASS) return <View style={[style, { backgroundColor: solid }]}>{children}</View>;
  return (
    <GlassView style={style} glassEffectStyle="regular" tintColor={solid} isInteractive={interactive} colorScheme={t.light ? 'light' : 'dark'}>
      {children}
    </GlassView>
  );
}
