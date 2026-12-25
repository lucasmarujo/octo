import { StyleSheet, Text, View } from 'react-native';

import { useSelect } from '../../core/store';
import { useHere, usePhase } from '../../shell/Here';
import { openComputers } from '../../sheets/Computers';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';

const styles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, height: 32, maxWidth: '100%' },
    dot: { width: 8, height: 8, borderRadius: 4 },
    name: { ...sans(15, 500, 20), color: t.textMuted, flexShrink: 1 },
  });

export function ComputerRow() {
  const t = useTheme();
  const s = useStyles(styles);
  const scope = useHere();
  const { device, workspace } = scope;
  const phase = usePhase();
  const session = useSelect(workspace.store, state => state.filter);
  const color = phase === 'live' ? t.done : phase === 'connecting' ? t.waiting : t.lost;
  const text = session === null ? device.name : `${device.name}, ${session}`;
  return (
    <Press style={s.row} slop={{ top: 8, bottom: 8, left: 12, right: 20 }} label={`${text}, choose a computer`} onPress={() => openComputers(scope)}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Text style={s.name} numberOfLines={1}>
        {text}
      </Text>
      <Icon name="chevron" size={16} color={t.textMuted} />
    </Press>
  );
}
