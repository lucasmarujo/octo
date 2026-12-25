import { StyleSheet, Text, View } from 'react-native';

import { title } from '../core/agents';
import { atLeast } from '../core/chat';
import { devices } from '../core/devices';
import type { AgentKind, ProfileSummary } from '../core/protocol';
import { useSelect, useStore } from '../core/store';
import { changePrefs, planLine, setupLine } from '../core/task';
import type { HereScope } from '../shell/Here';
import { kindColor } from '../theme/kinds';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { mono, sans } from '../theme/type';
import { Chip } from '../ui/Chip';
import { Circle, Item, Menu } from '../ui/Menu';
import { ProviderMark } from '../ui/ProviderMark';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';

const MARK = 20;
const SETUPS_SINCE = [0, 2, 57];

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    part: { gap: 10 },
    head: { ...sans(15, 600, 20), color: t.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    mark: mono(17),
  });

export function setupsCapable(version: string | null): boolean {
  return atLeast(version, SETUPS_SINCE);
}

function removeSetup(scope: HereScope, profile: ProfileSummary): void {
  if (!setupsCapable(scope.link.version)) return;
  openConfirm({ title: `Remove ${profile.name}?`, text: 'Only the saved setup goes away. Your agents stay.', action: 'Remove' }, () => scope.workspace.send({ type: 'deleteProfile', id: profile.id }));
}

function Body({ scope }: { scope: HereScope }) {
  const { link, workspace } = scope;
  const t = useTheme();
  const s = useStyles(styles);
  const { overview, usage } = useStore(link.store);
  useSelect(devices, list => list.find(device => device.id === scope.device.id)?.prefs || null);
  const kinds = (overview?.kinds || []).filter(kind => kind !== 'terminal');
  const profiles = overview?.profiles || [];
  const who = workspace.currentWho();
  const setup = workspace.currentProfile();
  const now = link.now();
  const choose = (kind: AgentKind) => {
    changePrefs(scope.device.id, { who: kind, profile: null });
    closeSheet();
  };
  const pick = (profile: ProfileSummary) => {
    changePrefs(scope.device.id, setup?.id === profile.id ? { profile: null } : { who: profile.agent, profile: profile.id });
    closeSheet();
  };
  return (
    <View style={s.all}>
      <Menu>
        {kinds.map(kind => {
          const plan = planLine(kind, usage, now);
          return (
            <Item
              key={kind}
              strong
              lead={
                <Circle>
                  <ProviderMark kind={kind} size={MARK} style={[s.mark, { color: kindColor(t, kind) }]} />
                </Circle>
              }
              text={title(kind)}
              detail={plan?.text}
              detailColor={plan?.low ? t.lost : undefined}
              tick={kind === who && !setup}
              onPress={() => choose(kind)}
            />
          );
        })}
        <Item icon="terminal" text="Just a terminal" tick={who === 'terminal'} onPress={() => choose('terminal')} />
      </Menu>
      {profiles.length ? (
        <View style={s.part}>
          <Text style={s.head}>Saved setups</Text>
          <View style={s.chips}>
            {profiles.map(profile => (
              <Chip key={profile.id} icon="star" text={profile.name} label={`${profile.name}, ${setupLine(profile, title(profile.agent))}`} on={setup?.id === profile.id} onPress={() => pick(profile)} onLongPress={() => removeSetup(scope, profile)} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function openWho(scope: HereScope): void {
  openSheet({ title: 'Who does it?', text: scope.link.store.get().usage?.length ? 'You see how much of each plan is left.' : null, content: <Body scope={scope} /> });
}
