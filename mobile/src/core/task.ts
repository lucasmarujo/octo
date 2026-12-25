import { changeDevice, findDevice } from './devices';
import type { DevicePrefs } from './devices';
import { plansOf } from './home';
import model from './model';
import type { AgentKind, AgentView, ProfileSummary, UsageEntry } from './protocol';
import { Store } from './store';

export type PlanLine = {
  text: string;
  low: boolean;
};

export type Folder = {
  name: string;
  path: string;
  inside: string;
};

export const RECENT_FOLDERS = 5;
const NO_PLAN: AgentKind[] = ['pi'];
const HOME = /^(?:[A-Za-z]:\/Users|\/Users|\/home)\/[^/]+(?=\/|$)/;

export const draft = new Store<string>('');

export function changePrefs(id: string, part: Partial<DevicePrefs>): void {
  const device = findDevice(id);
  if (device) changeDevice(id, { prefs: { ...device.prefs, ...part } });
}

export function planLine(kind: AgentKind, usage: UsageEntry[] | null, now: number): PlanLine | null {
  const plan = plansOf(usage).find(item => item.kind === kind);
  if (!plan) return NO_PLAN.includes(kind) ? { text: 'No limit', low: false } : null;
  if (!plan.low) return { text: `${plan.text} left`, low: false };
  const windows = (usage || []).find(entry => entry.kind === kind)?.windows || [];
  const tightest = windows.length ? windows.reduce((most, window) => (window.used > most.used ? window : most)) : null;
  const back = tightest && tightest.resetsAt && tightest.resetsAt > now ? `, back in ${model.duration(tightest.resetsAt - now)}` : '';
  return { text: `Almost out${back}`, low: true };
}

export function tidyPath(path: string): string {
  const plain = path.replace(/\\/g, '/').replace(/(.)\/$/, '$1');
  const at = plain.match(HOME);
  return at ? `~${plain.slice(at[0].length)}` : plain;
}

export function folderName(path: string): string {
  return tidyPath(path).split('/').filter(Boolean).pop() || path;
}

export function folderOf(path: string): Folder {
  const tidy = tidyPath(path);
  const name = folderName(path);
  const inside = tidy.slice(0, tidy.length - name.length);
  return { name, path, inside: inside.length > 1 ? inside.replace(/\/$/, '') : inside };
}

export function lately(agents: AgentView[], current: string): Folder[] {
  const paths = [current, ...[...agents].sort((first, second) => (second.startedAt || 0) - (first.startedAt || 0)).map(agent => agent.cwd)];
  return [...new Set(paths.filter(Boolean))].slice(0, RECENT_FOLDERS).map(folderOf);
}

export function setupLine(profile: ProfileSummary, name: string): string {
  return [name, profile.model, profile.effort].filter(Boolean).join(', ');
}
