import { AppState, Linking } from 'react-native';

import type { ActivityPhase, LiveActivityModule, RunningActivity } from '../../modules/octo-activity';
import { findDevice } from './devices';
import type { DeviceLink, LinkPhase } from './link';
import type { Links } from './links';
import { openDevice } from './nav';
import { settings } from './settings';
import type { AgentView, FollowView, Overview } from './protocol';

export type Shown = {
  phase: ActivityPhase;
  since: number;
  until: number | null;
};

export type Followed = {
  device: string;
  phase: LinkPhase;
  overview: Overview | null;
};

export type Step =
  | { kind: 'start'; device: string; agent: number; shown: Shown }
  | { kind: 'update'; id: string; shown: Shown }
  | { kind: 'end'; id: string; shown: Shown; linger: boolean }
  | { kind: 'unfollow'; device: string; agent: number };

export type AgentLink = {
  device: string;
  agent: number;
};

const LINK_SCHEME = 'octo:';
const LINK_HOST = 'agent';
const REACHABLE: LinkPhase[] = ['live', 'connecting'];
export const PENDING_MS = 15000;
export const AUTO_MAX = 3;

export function followsOf(overview: Overview | null, now: number): FollowView[] {
  return (overview?.follows || []).filter(follow => follow.until > now);
}

export function following(overview: Overview | null, agent: number, now: number): boolean {
  return followsOf(overview, now).some(follow => follow.agent === agent);
}

export function followable(overview: Overview | null, agent: AgentView): boolean {
  return Boolean(overview?.follows) && (agent.starting || agent.state === 'working' || agent.state === 'paused');
}

export function shownOf(agent: AgentView | undefined, reachable: boolean, now: number): Shown {
  if (!agent) return { phase: 'stale', since: now, until: now };
  const since = agent.turnStarted ?? agent.stateSince ?? agent.startedAt ?? now;
  const ended = agent.state === 'done' || agent.state === 'idle' || agent.state === 'exited';
  if (ended && !agent.starting) return { phase: 'done', since, until: Math.max(since, agent.stateSince ?? now) };
  if (agent.state === 'lost') return { phase: 'stale', since, until: Math.max(since, agent.stateSince ?? now) };
  if (!reachable) return { phase: 'stale', since, until: null };
  return { phase: agent.state === 'paused' && !agent.starting ? 'waiting' : 'working', since, until: null };
}

function same(running: RunningActivity, shown: Shown): boolean {
  return running.phase === shown.phase && running.since === shown.since && (running.until ?? null) === shown.until;
}

function keyOf(device: string, agent: number): string {
  return `${device}#${agent}`;
}

export function plan(
  devices: Followed[],
  running: RunningActivity[],
  started: ReadonlySet<string>,
  pending: ReadonlySet<string>,
  active: boolean,
  now: number,
): Step[] {
  const steps: Step[] = [];
  const known = new Map(devices.map(device => [device.device, device]));
  const shownBy = new Set<string>();
  for (const activity of running) {
    shownBy.add(keyOf(activity.device, activity.agent));
    const device = known.get(activity.device);
    if (!device) {
      steps.push({ kind: 'end', id: activity.id, shown: { phase: 'stale', since: activity.since, until: now }, linger: false });
      continue;
    }
    const reachable = REACHABLE.includes(device.phase);
    if (!device.overview) {
      if (!reachable && activity.phase !== 'stale') steps.push({ kind: 'update', id: activity.id, shown: { phase: 'stale', since: activity.since, until: null } });
      continue;
    }
    const followed = following(device.overview, activity.agent, now);
    const shown = shownOf(device.overview.agents.find(agent => agent.id === activity.agent), reachable, now);
    if (shown.phase === 'done' || (shown.phase === 'stale' && shown.until !== null)) {
      steps.push({ kind: 'end', id: activity.id, shown, linger: shown.phase === 'done' });
      if (followed) steps.push({ kind: 'unfollow', device: activity.device, agent: activity.agent });
    } else if (!followed) {
      if (!pending.has(keyOf(activity.device, activity.agent))) steps.push({ kind: 'end', id: activity.id, shown, linger: false });
    } else if (!same(activity, shown)) {
      steps.push({ kind: 'update', id: activity.id, shown });
    }
  }
  for (const device of devices) {
    if (!device.overview || device.phase !== 'live') continue;
    for (const follow of followsOf(device.overview, now)) {
      const key = keyOf(device.device, follow.agent);
      if (shownBy.has(key)) continue;
      const shown = shownOf(device.overview.agents.find(agent => agent.id === follow.agent), true, now);
      if (started.has(key) || shown.phase === 'done' || shown.phase === 'stale') steps.push({ kind: 'unfollow', device: device.device, agent: follow.agent });
      else if (active) steps.push({ kind: 'start', device: device.device, agent: follow.agent, shown });
    }
  }
  return steps;
}

export function toFollow(devices: Followed[], running: RunningActivity[], offered: ReadonlySet<string>, now: number): { device: string; agent: AgentView; key: string }[] {
  const free = AUTO_MAX - running.length;
  if (free <= 0) return [];
  const found: { device: string; agent: AgentView; key: string }[] = [];
  for (const { device, phase, overview } of devices) {
    if (phase !== 'live' || !overview) continue;
    for (const agent of overview.agents) {
      if (agent.kind === 'terminal' || agent.state !== 'working' || !followable(overview, agent) || following(overview, agent.id, now)) continue;
      const key = `${keyOf(device, agent.id)}@${agent.turnStarted ?? agent.stateSince ?? 0}`;
      if (!offered.has(key)) found.push({ device, agent, key });
    }
  }
  return found.sort((first, second) => (second.agent.turnStarted || 0) - (first.agent.turnStarted || 0)).slice(0, free);
}

export function agentLink(url: string | null | undefined): AgentLink | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== LINK_SCHEME || parsed.hostname !== LINK_HOST) return null;
  const device = parsed.searchParams.get('device');
  const agent = Number(parsed.searchParams.get('agent'));
  if (!device || !Number.isInteger(agent) || agent < 0) return null;
  return { device, agent };
}

export class LiveActivities {
  private readonly started = new Set<string>();
  private readonly ending = new Set<string>();
  private readonly begun = new Map<string, number>();
  private readonly offered = new Set<string>();

  constructor(
    private readonly native: LiveActivityModule | null,
    private readonly unfollow: (device: string, agent: number) => void,
  ) {}

  supported(): boolean {
    return Boolean(this.native);
  }

  enabled(): boolean {
    return Boolean(this.native && this.native.enabled());
  }

  begin(device: string, agent: AgentView, now: number): boolean {
    if (!this.native || !this.native.enabled()) return false;
    const key = keyOf(device, agent.id);
    const running = this.native.list().some(activity => keyOf(activity.device, activity.agent) === key);
    if (running) return true;
    const shown = shownOf(agent, true, now);
    const id = this.native.start(device, agent.id, shown.phase, shown.since, shown.until);
    if (!id) return false;
    this.started.add(key);
    this.begun.set(key, now);
    return true;
  }

  followWorking(devices: Followed[], now: number, follow: (device: string, agent: number) => void): void {
    if (!this.native || !this.native.enabled()) return;
    for (const { device, agent, key } of toFollow(devices, this.native.list(), this.offered, now)) {
      this.offered.add(key);
      if (this.begin(device, agent, now)) follow(device, agent.id);
    }
  }

  reconcile(devices: Followed[], active: boolean, now: number): Promise<void> {
    if (!this.native) return Promise.resolve();
    const native = this.native;
    const work: Promise<void>[] = [];
    for (const [key, at] of this.begun) if (now - at >= PENDING_MS) this.begun.delete(key);
    for (const step of plan(devices, native.list(), this.started, new Set(this.begun.keys()), active, now)) {
      if (step.kind === 'start') {
        const id = native.enabled() ? native.start(step.device, step.agent, step.shown.phase, step.shown.since, step.shown.until) : null;
        if (id) this.started.add(keyOf(step.device, step.agent));
      } else if (step.kind === 'update') {
        if (!this.ending.has(step.id)) work.push(native.update(step.id, step.shown.phase, step.shown.since, step.shown.until));
      } else if (step.kind === 'end') {
        if (this.ending.has(step.id)) continue;
        this.ending.add(step.id);
        const ended = native.end(step.id, step.shown.phase, step.shown.since, step.shown.until, step.linger);
        work.push(ended.finally(() => this.ending.delete(step.id)));
      } else {
        this.started.delete(keyOf(step.device, step.agent));
        this.unfollow(step.device, step.agent);
      }
    }
    return Promise.all(work).then(
      () => undefined,
      () => undefined,
    );
  }
}

export function followedOf(all: ReadonlyMap<string, DeviceLink>): Followed[] {
  return [...all.values()].map(link => {
    const state = link.store.get();
    return { device: link.id, phase: state.phase, overview: state.overview };
  });
}

function openLinked(url: string | null | undefined): void {
  const target = agentLink(url);
  if (target && findDevice(target.device)) openDevice(target.device, target.agent);
}

export function watchActivities(links: Links, activities: LiveActivities): void {
  Linking.getInitialURL().then(openLinked, () => undefined);
  Linking.addEventListener('url', event => openLinked(event.url));
  if (!activities.supported()) return;
  const reconcile = () => {
    const active = AppState.currentState === 'active';
    const followed = followedOf(links.store.get());
    if (active && settings.get().lockScreen) activities.followWorking(followed, Date.now(), (device, agent) => links.of(device)?.send({ type: 'follow', agent }));
    activities.reconcile(followed, active, Date.now());
  };
  let stops: (() => void)[] = [];
  const watch = () => {
    stops.forEach(stop => stop());
    stops = [...links.store.get().values()].map(link => link.store.subscribe(reconcile));
    reconcile();
  };
  links.store.subscribe(watch);
  settings.subscribe(reconcile);
  AppState.addEventListener('change', reconcile);
  watch();
}
