import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';

import { BotsFeed } from '../core/bots';
import { reducedNow } from '../core/calm';
import { ConnectorsFeed } from '../core/connectors';
import type { Device } from '../core/devices';
import { devices, findDevice } from '../core/devices';
import { openFile } from '../core/files';
import { FlowsFeed } from '../core/flows';
import { buzz } from '../core/haptics';
import type { DeviceLink, LinkPhase } from '../core/link';
import type { DiffMsg } from '../core/protocol';
import { links } from '../core/runtime';
import { settings } from '../core/settings';
import { SpendFeed } from '../core/spend';
import { Store, useSelect, useStore } from '../core/store';
import { Workspace } from '../core/workspace';
import { toast } from '../ui/Toast';
import { hereOf } from './hereOf';

export type HereScope = {
  device: Device;
  link: DeviceLink;
  workspace: Workspace;
  spend: SpendFeed;
  bots: BotsFeed;
  connectors: ConnectorsFeed;
  flows: FlowsFeed;
  diffs: Store<DiffMsg | null>;
};

const NO_PREFS = { who: null, worktree: false, bypass: false };
const HereContext = createContext<HereScope | null>(null);

export function useHere(): HereScope {
  const scope = useContext(HereContext);
  if (!scope) throw new Error('this component needs a paired computer around it');
  return scope;
}

export function usePhase(): LinkPhase {
  return useSelect(useHere().link.store, state => state.phase);
}

function Feeds({ device, link, children }: { device: Device; link: DeviceLink; children: React.ReactNode }) {
  const id = device.id;
  const made = useMemo(() => {
    const diffs = new Store<DiffMsg | null>(null);
    const workspace = new Workspace(link, {
      toast: (text, tone, title) => toast(text, tone, title ? { title } : {}),
      buzz,
      diff: message => diffs.set(message),
      prefs: () => findDevice(id)?.prefs || NO_PREFS,
      reduced: reducedNow,
      open: openFile,
    });
    return { diffs, workspace, spend: new SpendFeed(link), bots: new BotsFeed(link), connectors: new ConnectorsFeed(link), flows: new FlowsFeed(link) };
  }, [link, id]);
  const phase = useSelect(link.store, state => state.phase);
  const waiting = useSelect(link.store, state => (state.overview?.agents || []).filter(agent => agent.state === 'paused').map(agent => agent.id).join(','));

  useEffect(
    () => () => {
      made.workspace.dispose();
      made.spend.dispose();
      made.bots.dispose();
      made.connectors.dispose();
      made.flows.dispose();
    },
    [made],
  );

  useEffect(() => {
    if (phase !== 'live') return;
    made.spend.prefetch();
    made.connectors.prefetch();
  }, [made, phase]);

  useEffect(() => {
    if (phase === 'live') made.bots.prefetch();
  }, [made, phase, waiting]);

  const scope = useMemo<HereScope>(() => ({ device, link, ...made }), [device, link, made]);
  return <HereContext.Provider value={scope}>{children}</HereContext.Provider>;
}

export function Here({ children }: { children: React.ReactNode }) {
  const list = useStore(devices);
  const all = useStore(links.store);
  const chosen = useSelect(settings, state => state.computer);
  const last = useRef<{ device: Device; link: DeviceLink } | null>(null);
  const device = hereOf(list, chosen);
  const link = device ? all.get(device.id) : undefined;
  if (device && link) last.current = { device, link };
  const shown = last.current;
  if (!shown) return null;
  return (
    <Feeds key={shown.device.id} device={shown.device} link={shown.link}>
      {children}
    </Feeds>
  );
}
