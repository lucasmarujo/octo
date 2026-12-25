import { StyleSheet, Text, View } from 'react-native';

import { clearAsk, engineKinds, engineName, installedEngines, secondaryChoices } from '../core/octo';
import { useStore } from '../core/store';
import type { HereScope } from '../shell/Here';
import { kindColor } from '../theme/kinds';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { mono, sans } from '../theme/type';
import { Button } from '../ui/Button';
import { Circle, Item, Menu } from '../ui/Menu';
import { ProviderMark } from '../ui/ProviderMark';
import { openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';

const MARK = 20;

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    head: { ...sans(15, 600, 20), color: t.text },
    mark: mono(17),
  });

function Lead({ kind }: { kind: string }) {
  const t = useTheme();
  const s = useStyles(styles);
  return (
    <Circle>
      <ProviderMark kind={kind} size={MARK} style={[s.mark, { color: kindColor(t, kind) }]} />
    </Circle>
  );
}

function Body({ scope }: { scope: HereScope }) {
  const { octo } = scope.workspace;
  const s = useStyles(styles);
  const view = useStore(octo.view);
  if (!view) return null;
  const installed = installedEngines(view);
  const backups = secondaryChoices(view);
  return (
    <View style={s.all}>
      <Menu>
        {engineKinds(view).map(kind => (
          <Item key={kind} strong lead={<Lead kind={kind} />} text={engineName(kind)} detail={!installed.includes(kind) ? 'Not on this computer' : (kind === view.primary && view.primaryModel) || 'Best one it can use'} tick={kind === view.primary} disabled={!installed.includes(kind)} onPress={() => octo.setEngine('primary', kind)} />
        ))}
      </Menu>
      {backups.length ? (
        <View>
          <Text style={s.head}>If that one fails</Text>
          <Menu>
            {backups.map(kind => (
              <Item key={kind} strong lead={<Lead kind={kind} />} text={engineName(kind)} detail="Takes over by itself" tick={kind === view.secondary} onPress={() => octo.setEngine('secondary', kind === view.secondary ? null : kind)} />
            ))}
          </Menu>
        </View>
      ) : null}
      <Button kind="danger" text="Clear the conversation" onPress={() => openConfirm(clearAsk(), () => octo.clearChat())} />
    </View>
  );
}

export function openEngine(scope: HereScope): void {
  openSheet({ title: 'Who thinks for Octo?', content: <Body scope={scope} /> });
}
