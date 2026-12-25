import { StyleSheet, View } from 'react-native';

import { title } from '../core/agents';
import { devices } from '../core/devices';
import { swap, write } from '../core/nav';
import { useSelect } from '../core/store';
import { changePrefs } from '../core/task';
import type { HereScope } from '../shell/Here';
import { ToggleRow } from '../ui/Card';
import { Button } from '../ui/Button';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';
import { setupsCapable } from './Who';

const NEVER = { title: 'Let it do anything?', text: 'It will edit, delete and run commands without asking you first.', action: 'Yes, never ask' };

const styles = StyleSheet.create({ all: { gap: 16 } });

function Body({ scope }: { scope: HereScope }) {
  const id = scope.device.id;
  const prefs = useSelect(devices, list => list.find(device => device.id === id)?.prefs || scope.device.prefs);
  const { link, workspace } = scope;
  const bypass = (on: boolean) => {
    if (!on) {
      changePrefs(id, { bypass: false });
      return;
    }
    openConfirm(NEVER, () => changePrefs(id, { bypass: true }), { stay: 'Keep asking me', kind: 'warn' });
  };
  const save = () => {
    const who = workspace.currentWho();
    closeSheet();
    write({
      title: 'Save as a setup',
      placeholder: 'Careful review',
      max: 40,
      hint: `Next time one tap picks ${title(who)} with the instructions you write now.`,
      done: name => {
        if (workspace.overview()?.profiles?.some(profile => profile.name === name)) return 'You already have one with this name.';
        swap({
          name: 'write',
          spec: {
          title: 'How should it work?',
          long: true,
          empty: true,
          placeholder: 'Read everything first and write tests',
          hint: 'It reads this at the start of every task. You can leave it empty.',
          done: instructions => workspace.send({ type: 'saveProfile', profile: { name, agent: who, instructions } }),
          },
        });
        return undefined;
      },
    });
  };
  return (
    <View style={styles.all}>
      <View>
        <ToggleRow tall={72} icon="copy" title="Work on a copy" text="Your files stay safe until you merge" on={prefs.worktree} flip={on => changePrefs(id, { worktree: on })} />
        <ToggleRow tall={72} last icon="bolt" title="Never ask me" text="It runs everything without permission" on={prefs.bypass} flip={bypass} />
      </View>
      {setupsCapable(link.version) ? <Button text="Save as a setup" onPress={save} /> : null}
    </View>
  );
}

export function openMore(scope: HereScope): void {
  openSheet({ title: 'More options', text: 'Fine to leave as it is.', content: <Body scope={scope} /> });
}
