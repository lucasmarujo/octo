import { StyleSheet, View } from 'react-native';

import { bypassAsk, MODE_NAMES, projectBypassConfirm } from '../core/octo';
import { push } from '../core/nav';
import type { Mode } from '../core/protocol';
import { useStore } from '../core/store';
import { folderName, tidyPath } from '../core/task';
import { Modes } from '../screens/octo/Modes';
import type { HereScope } from '../shell/Here';
import { useTheme } from '../theme/ThemeContext';
import { Button } from '../ui/Button';
import { Row } from '../ui/Card';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';

const ROW = 72;
const styles = StyleSheet.create({ all: { gap: 16 } });

function Body({ scope, project }: { scope: HereScope; project: string }) {
  const { octo } = scope.workspace;
  const t = useTheme();
  const view = useStore(octo.view);
  if (!view) return null;
  const override = view.projects.find(entry => entry.path === project)?.mode || null;
  const choose = (mode: Mode | null) => {
    if (mode === override) {
      closeSheet();
      return;
    }
    if (projectBypassConfirm(view, override, mode)) {
      openConfirm(bypassAsk(folderName(project)), () => octo.setProjectMode(project, mode), { stay: 'Not now', kind: 'warn' });
      return;
    }
    octo.setProjectMode(project, mode);
  };
  return (
    <View style={styles.all}>
      <View>
        <Row icon="octo" iconColor={override === null ? t.accent : undefined} tall={ROW} title="Same as the others" text={MODE_NAMES[view.mode]} tick={override === null} onPress={() => choose(null)} />
        <Modes chosen={override} onPick={choose} />
      </View>
      <Button
        text={`Write rules for ${folderName(project)}`}
        onPress={() => {
          closeSheet();
          push({ name: 'rules', project });
        }}
      />
    </View>
  );
}

export function openProject(scope: HereScope, project: string): void {
  const path = tidyPath(project);
  openSheet({ title: folderName(project), text: path === folderName(project) ? null : path, content: <Body scope={scope} project={project} /> });
}
