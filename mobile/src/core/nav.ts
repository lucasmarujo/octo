import type { KeyboardTypeOptions } from 'react-native';

import { findDevice } from './devices';
import { changeSettings, settings } from './settings';
import { Store } from './store';

export type Tab = 'agents' | 'octo' | 'bots' | 'you';

export type Origin = {
  y: number;
  height: number;
};

export type WriteSpec = {
  title: string;
  line?: string;
  about?: string;
  initial?: string;
  placeholder?: string;
  hint?: string;
  long?: boolean;
  max?: number;
  empty?: boolean;
  keyboard?: KeyboardTypeOptions;
  toggle?: { text: string; on: boolean };
  done: (text: string, toggled: boolean) => string | void;
};

export type Page =
  | { name: 'agent'; agent: number }
  | { name: 'helper'; agent: number; helper: string }
  | { name: 'changes'; agent: number }
  | { name: 'resting' }
  | { name: 'task'; text?: string }
  | { name: 'write'; spec: WriteSpec }
  | { name: 'scan'; replace?: string }
  | { name: 'connected'; device: string }
  | { name: 'answers' }
  | { name: 'activity' }
  | { name: 'octoSettings' }
  | { name: 'projects' }
  | { name: 'rules'; project: string | null }
  | { name: 'bot'; bot: number }
  | { name: 'botTalk'; bot: number }
  | { name: 'botAsk'; bot: number }
  | { name: 'group'; group: number }
  | { name: 'newBot' }
  | { name: 'describe' }
  | { name: 'limits' }
  | { name: 'spending' }
  | { name: 'apps' }
  | { name: 'computers' }
  | { name: 'alerts' }
  | { name: 'look' };

export type Entry = {
  key: number;
  page: Page;
  from: Origin | null;
};

export type NavState = {
  tab: Tab;
  pages: Entry[];
};

export type Watching = {
  device: string;
  agent: number | null;
};

const START: NavState = { tab: 'agents', pages: [] };
const RISING: Page['name'][] = ['task', 'write', 'rules', 'scan', 'describe', 'connected'];
const ASKING: Page['name'][] = ['rules'];
let keys = 0;

export const nav = new Store<NavState>(START);
export const watching = new Store<Watching | null>(null);

export function watch(target: Watching): () => void {
  watching.set(target);
  return () => {
    if (watching.get() === target) watching.set(null);
  };
}

function entry(page: Page, from: Origin | null = null): Entry {
  keys += 1;
  return { key: keys, page, from };
}

export function rises(page: Page): boolean {
  return RISING.includes(page.name);
}

export function asksToLeave(page: Page): boolean {
  return ASKING.includes(page.name);
}

export function samePage(first: Page, second: Page): boolean {
  if (first.name !== second.name || first.name === 'write') return false;
  return JSON.stringify(first) === JSON.stringify(second);
}

export function goTab(tab: Tab): void {
  if (nav.get().tab !== tab) nav.patch({ tab });
}

export function push(page: Page, from: Origin | null = null): void {
  nav.update(state => {
    const top = state.pages[state.pages.length - 1];
    if (top && samePage(top.page, page)) return state;
    return { ...state, pages: [...state.pages, entry(page, from)] };
  });
}

export function swap(page: Page): void {
  nav.update(state => ({ ...state, pages: [...state.pages.slice(0, -1), entry(page)] }));
}

export function pop(): boolean {
  if (!nav.get().pages.length) return false;
  nav.update(state => ({ ...state, pages: state.pages.slice(0, -1) }));
  return true;
}

export function closePage(key: number): void {
  nav.update(state => {
    const at = state.pages.findIndex(item => item.key === key);
    return at < 0 ? state : { ...state, pages: state.pages.slice(0, at) };
  });
}

export function home(tab?: Tab): void {
  nav.update(state => ({ tab: tab || state.tab, pages: [] }));
}

export function write(spec: WriteSpec): void {
  push({ name: 'write', spec });
}

export function chooseDevice(id: string): void {
  if (settings.get().computer !== id) changeSettings({ computer: id });
}

function enter(id: string, tab: Tab, page: Page | null): void {
  const moved = settings.get().computer !== id;
  chooseDevice(id);
  const state = nav.get();
  const top = state.pages[state.pages.length - 1];
  if (!moved && page && top && samePage(top.page, page)) return;
  nav.set({ tab, pages: page ? [entry(page)] : [] });
}

export function openPairing(replace?: string): void {
  push({ name: 'scan', replace });
}

export function openDevice(id: string, agent?: number): void {
  if (!findDevice(id)) return;
  enter(id, 'agents', agent === undefined ? null : { name: 'agent', agent });
}

export function openBot(id: string, bot: number): void {
  if (!findDevice(id)) return;
  enter(id, 'bots', { name: 'botAsk', bot });
}

export function openLimits(id: string): void {
  if (!findDevice(id)) return;
  enter(id, 'you', { name: 'limits' });
}
