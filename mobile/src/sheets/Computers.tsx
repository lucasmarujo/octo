import { StyleSheet, Text, View } from 'react-native';

import { waiting } from '../core/agents';
import type { Device } from '../core/devices';
import { devices } from '../core/devices';
import { deviceLine, left, sorted } from '../core/home';
import type { DeviceLink } from '../core/link';
import { chooseDevice, openPairing, write } from '../core/nav';
import { links } from '../core/runtime';
import { settings } from '../core/settings';
import { useSelect, useStore } from '../core/store';
import { hereOf } from '../shell/hereOf';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Chip } from '../ui/Chip';
import { Circle, Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';

const styles = (t: Theme) =>
  StyleSheet.create({
    part: { gap: 10 },
    head: { ...sans(15, 600, 20), color: t.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  });

type DeviceItemProps = {
  device: Device;
  link: DeviceLink;
  chosen: boolean;
  needs?: number;
};

function HereItem({ scope, ...rest }: DeviceItemProps & { scope: HereScope }) {
  const { device, link, workspace, bots, flows } = scope;
  const agents = useSelect(link.store, state => state.overview?.agents);
  const answered = useSelect(workspace.store, state => state.answered);
  const gone = useStore(left);
  const octo = useStore(workspace.octo.view);
  const listed = useSelect(bots.store, state => state.bots);
  const asks = useStore(flows.store);
  const { needs } = sorted({ device: device.id, agents: agents || [], answered, left: gone, octo, bots: listed, flows: asks, whole: true });
  return <DeviceItem {...rest} needs={needs.length} />;
}

function DeviceItem({ device, link, chosen, needs }: DeviceItemProps) {
  const t = useTheme();
  const { phase, overview } = useStore(link.store);
  const line = deviceLine(phase, overview, needs);
  return (
    <Item
      lead={<Circle icon="computer" />}
      strong
      text={device.name}
      detail={line.text}
      detailColor={line.waiting ? t.waiting : undefined}
      tick={chosen}
      onPress={() => {
        chooseDevice(device.id);
        closeSheet();
      }}
    />
  );
}

function newSession(scope: HereScope): void {
  closeSheet();
  write({
    title: 'New session',
    placeholder: 'launch',
    hint: 'A session keeps the agents of one subject together.',
    done: name => {
      if (scope.workspace.overview()?.sessions.some(session => session.name === name)) return 'You already have one with this name.';
      scope.workspace.newSession(name);
      return undefined;
    },
  });
}

function Sessions({ scope }: { scope: HereScope }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { link, workspace } = scope;
  const overview = useSelect(link.store, state => state.overview);
  const { filter, savedView } = useStore(workspace.store);
  if (!overview) return null;
  const views = overview.views || [];
  const pick = (name: string | null) => {
    workspace.pickSession(name);
    closeSheet();
  };
  return (
    <>
      <View style={s.part}>
        <Text style={s.head}>Session</Text>
        <View style={s.chips}>
          <Chip text="All" note={String(overview.agents.length)} on={filter === null} onPress={() => pick(null)} />
          {overview.sessions.map(session => {
            const agents = overview.agents.filter(agent => agent.session === session.name);
            return <Chip key={session.name} text={session.name} note={agents.length ? String(agents.length) : undefined} dot={agents.some(waiting) ? t.waiting : null} on={filter === session.name} onPress={() => pick(session.name)} />;
          })}
          <Chip icon="plus" text="New" label="New session" onPress={() => newSession(scope)} />
        </View>
      </View>
      {views.length ? (
        <View style={s.part}>
          <Text style={s.head}>Saved views</Text>
          <View style={s.chips}>
            {views.map(view => (
              <Chip
                key={view.id}
                text={view.name}
                on={savedView === view.id}
                onPress={() => {
                  workspace.pickView(view.id);
                  closeSheet();
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

function Body({ scope }: { scope?: HereScope }) {
  const list = useStore(devices);
  const all = useStore(links.store);
  const chosen = useSelect(settings, state => state.computer);
  const here = hereOf(list, chosen);
  return (
    <>
      <Menu>
        {list.map(device => {
          const link = all.get(device.id);
          if (!link) return null;
          const item = { device, link, chosen: here?.id === device.id };
          return scope?.device.id === device.id ? <HereItem key={device.id} scope={scope} {...item} /> : <DeviceItem key={device.id} {...item} />;
        })}
        <Item
          lead={<Circle icon="plus" hollow />}
          strong
          text="Add a computer"
          onPress={() => {
            closeSheet();
            openPairing();
          }}
        />
      </Menu>
      {scope ? <Sessions scope={scope} /> : null}
    </>
  );
}

export function openComputers(scope?: HereScope): void {
  openSheet({ title: 'Where are you looking?', content: <Body scope={scope} /> });
}
