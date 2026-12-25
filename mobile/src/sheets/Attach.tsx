import { StyleSheet, Text, View } from 'react-native';

import { MAX_ATTACHMENTS, MAX_FILE_BYTES, refusalText, sizeLabel } from '../core/attach';
import type { PickFrom } from '../core/picker';
import { pick } from '../core/picker';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import type { IconName } from '../ui/Icon';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { closeSheet, openSheet } from '../ui/Sheet';
import { toast } from '../ui/Toast';

type Choice = {
  from: PickFrom;
  icon: IconName;
  text: string;
};

const CHOICES: Choice[] = [
  { from: 'camera', icon: 'camera', text: 'Camera' },
  { from: 'library', icon: 'photo', text: 'Photos' },
  { from: 'file', icon: 'file', text: 'Files' },
];
const FULL = `You can add up to ${MAX_ATTACHMENTS} files.`;
const NO_CAMERA = 'Allow the camera for Octo in the settings of the phone to take a photo.';
const NOT_OPENED = 'The phone could not open that.';

const styles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, height: 112, borderRadius: 22, backgroundColor: t.surfaceRaised, alignItems: 'center', justifyContent: 'center', gap: 10 },
    text: { ...sans(16, 600, 20), color: t.text },
  });

function Tiles({ scope }: { scope: HereScope }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { uploads } = scope.workspace;
  const choose = (from: PickFrom) => {
    closeSheet();
    const room = MAX_ATTACHMENTS - uploads.store.get().length;
    if (room <= 0) {
      toast(FULL, 'warn');
      return;
    }
    pick(from, room).then(
      result => {
        const note = result.denied ? NO_CAMERA : refusalText(uploads.add(result.files));
        if (note) toast(note, 'warn');
      },
      () => toast(NOT_OPENED, 'error'),
    );
  };
  return (
    <View style={s.row}>
      {CHOICES.map(choice => (
        <Press key={choice.from} style={s.tile} label={choice.text} onPress={() => choose(choice.from)}>
          <Icon name={choice.icon} size={26} color={t.text} />
          <Text style={s.text}>{choice.text}</Text>
        </Press>
      ))}
    </View>
  );
}

export function openAttach(scope: HereScope): void {
  openSheet({ title: 'Add something', text: `Up to ${MAX_ATTACHMENTS} files, ${sizeLabel(MAX_FILE_BYTES)} each.`, content: <Tiles scope={scope} /> });
}
