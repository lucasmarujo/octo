import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeContext';

export function Shade() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={[styles.shade, { height: insets.top, backgroundColor: t.bg }]} pointerEvents="none" />;
}

const styles = StyleSheet.create({ shade: { position: 'absolute', left: 0, right: 0, top: 0 } });
