import { StyleSheet, Text } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { connectorMark, markColor } from '../core/connectors';
import { useTheme } from '../theme/ThemeContext';
import { sans } from '../theme/type';

type Props = {
  id: string;
  name: string;
  size?: number;
};

const SIZE = 22;

export function ConnectorMark({ id, name, size = SIZE }: Props) {
  const t = useTheme();
  const mark = connectorMark(id, name);
  const color = markColor(mark, t.light, t.text, t.textMuted);
  if (mark.kind === 'letter') return <Text style={[styles.letter, { width: size, color }]}>{mark.text}</Text>;
  return <SvgXml xml={mark.xml} width={size} height={size} color={color} />;
}

const styles = StyleSheet.create({ letter: { ...sans(17, 700, 22), textAlign: 'center' } });
