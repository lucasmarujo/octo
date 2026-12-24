import type { Device } from './devices';
import { changeDevice, devices, findDevice } from './devices';
import type { Heard, Identity, Transport } from './link';
import { DeviceLink, ownerOf } from './link';
import type { AgentView, BridgeMsg, Overview } from './protocol';
import type { Moved } from './push';
import { push } from './push';
import { settings } from './settings';
import { Store } from './store';

export type Attention = {
  device: string;
  agent: AgentView;
  kind: 'needs' | 'done';
};

export type Noticed = (attention: Attention) => void;

export const STALE_AFTER_MS = 30000;
export const SEEN_EVERY_MS = 60000;

export function attentionOf(device: string, previous: Overview | null, next: Overview): Attention[] {
  if (!previous) return [];
  const before = new Map(previous.agents.map(agent => [agent.id, agent.state]));
  const found: Attention[] = [];
  for (const agent of next.agents) {
    const was = before.get(agent.id);
    if (!was || was === agent.state) continue;
    if (agent.state === 'paused') found.push({ device, agent, kind: 'needs' });
    else if (agent.state === 'done' && was === 'working' && agent.kind !== 'terminal' && agent.flow === undefined) found.push({ device, agent, kind: 'done' });
  }
  return found;
}

export class Links {
  readonly store = new Store<ReadonlyMap<string, DeviceLink>>(new Map());
  private readonly noticed = new Set<Noticed>();
  private hiddenAt: number | null = null;
  private stop: (() => void) | null = null;
  private identity: Identity | null = null;

  constructor(private readonly transport: Transport) {}

  start(identity: Identity): void {
    if (this.stop) return;
    this.identity = identity;
    const listed = devices.subscribe(() => this.sync(devices.get()));
    const pushed = push.subscribe(() => this.announce());
    const chosen = settings.subscribe(() => this.announce());
    this.stop = () => {
      chosen();
      listed();
      pushed();
    };
    this.sync(devices.get());
  }

  shut(): void {
    if (this.stop) this.stop();
    this.stop = null;
    for (const link of this.store.get().values()) link.dispose();
    this.store.set(new Map());
  }

  of(device: string | null): DeviceLink | null {
    return (device && this.store.get().get(device)) || null;
  }

  notice(noticed: Noticed): () => void {
    this.noticed.add(noticed);
    return () => {
      this.noticed.delete(noticed);
    };
  }

  follow(moved: Moved): void {
    this.of(moved.device)?.follow(moved.url);
  }

  onReady(session: string): void {
    this.of(ownerOf(session))?.onReady(session);
  }

  onMessage(session: string, text: string): void {
    this.of(ownerOf(session))?.onMessage(session, text);
  }

  onClosed(session: string, code: number): void {
    this.of(ownerOf(session))?.onClosed(session, code);
  }

  foreground(now: number): void {
    const away = this.hiddenAt === null ? 0 : now - this.hiddenAt;
    this.hiddenAt = null;
    for (const link of this.store.get().values()) {
      if (away >= STALE_AFTER_MS) link.restart();
      else link.reconnectNow();
    }
  }

  background(now: number): void {
    this.hiddenAt = now;
  }

  private sync(list: Device[]): void {
    const identity = this.identity;
    if (!identity) return;
    const current = this.store.get();
    const next = new Map<string, DeviceLink>();
    let changed = current.size !== list.length;
    for (const device of list) {
      const known = current.get(device.id);
      if (known) {
        if (!known.targets(device.url, device.key)) known.retarget(device.url, device.key);
        next.set(device.id, known);
        continue;
      }
      const link = new DeviceLink(device.id, device.url, device.key, this.transport, identity);
      link.listen(this.hear(device.id));
      const news = push.get();
      if (news.known) link.announce(news.token, settings.get().alerts);
      link.connect();
      next.set(device.id, link);
      changed = true;
    }
    for (const [id, link] of current) {
      if (next.has(id)) continue;
      link.announce(null);
      link.dispose();
    }
    if (changed) this.store.set(next);
  }

  private announce(): void {
    const news = push.get();
    if (!news.known) return;
    for (const link of this.store.get().values()) link.announce(news.token, settings.get().alerts);
  }

  private saw(id: string, now: number): void {
    const seen = findDevice(id)?.seenAt || 0;
    if (now - seen >= SEEN_EVERY_MS) changeDevice(id, { seenAt: now });
  }

  private hear(device: string): Heard {
    return (message: BridgeMsg, previous: Overview | null) => {
      if (message.type === 'welcome') changeDevice(device, { name: message.host, url: this.of(device)?.address() });
      if (message.type !== 'state') return;
      this.saw(device, Date.now());
      for (const attention of attentionOf(device, previous, message)) {
        for (const noticed of [...this.noticed]) noticed(attention);
      }
    };
  }
}
