import { MODE_NAMES, MODE_TEXTS, MODES } from '../../core/octo';
import type { Mode } from '../../core/protocol';
import { useTheme } from '../../theme/ThemeContext';
import { Row } from '../../ui/Card';
import type { IconName } from '../../ui/Icon';

const MODE_ICONS: Record<Mode, IconName> = { observe: 'eye', moderate: 'shield', bypass: 'bolt' };
const ROW = 72;

type Props = {
  chosen: Mode | null;
  onPick: (mode: Mode) => void;
};

export function Modes({ chosen, onPick }: Props) {
  const t = useTheme();
  return (
    <>
      {MODES.map((mode, index) => (
        <Row key={mode} icon={MODE_ICONS[mode]} iconColor={chosen === mode ? t.accent : undefined} tall={ROW} title={MODE_NAMES[mode]} text={MODE_TEXTS[mode]} tick={chosen === mode} last={index === MODES.length - 1} onPress={() => onPick(mode)} />
      ))}
    </>
  );
}
