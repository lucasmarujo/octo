import { asksToLeave, closePage, goTab, home, nav, openBot, openDevice, openLimits, openPairing, pop, push, rises, swap, watch, watching, write } from '../src/core/nav';
import { devices } from '../src/core/devices';
import { changeSettings, settings } from '../src/core/settings';
import { hereOf } from '../src/shell/hereOf';
import type { Layer } from '../src/shell/layers';
import { depthOf, layered, without } from '../src/shell/layers';
import { nativeBar, pathOf, tabAt, TABS } from '../src/shell/tabs';

jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));
jest.mock('../modules/octo-link', () => ({ __esModule: true, default: { open: jest.fn(), send: jest.fn(), close: jest.fn(), addListener: jest.fn() } }));

const names = () => nav.get().pages.map(entry => entry.page.name);
const paired = (id: string) => ({ id, name: id }) as never;

beforeEach(() => {
  nav.set({ tab: 'agents', pages: [] });
  devices.set([paired('home'), paired('work')]);
  changeSettings({ computer: 'home' });
});

describe('the pages over the tabs', () => {
  test('only the rules ask before they are left by a swipe', () => {
    expect(asksToLeave({ name: 'rules', project: null })).toBe(true);
    expect(asksToLeave({ name: 'task' })).toBe(false);
  });

  it('stack, never the same one twice in a row, and go back one at a time', () => {
    push({ name: 'agent', agent: 7 }, { y: 200, height: 76 });
    push({ name: 'agent', agent: 7 });
    push({ name: 'changes', agent: 7 });
    expect(names()).toEqual(['agent', 'changes']);
    expect(nav.get().pages[0].from).toEqual({ y: 200, height: 76 });
    expect(pop()).toBe(true);
    expect(pop()).toBe(true);
    expect(pop()).toBe(false);
  });

  it('close with everything above them, however late the animation ends', () => {
    push({ name: 'bot', bot: 1 });
    push({ name: 'botTalk', bot: 1 });
    closePage(nav.get().pages[0].key);
    expect(names()).toEqual([]);
    closePage(999);
    expect(names()).toEqual([]);
  });

  it('take the place of the one before, or leave all at once on a tab', () => {
    push({ name: 'scan' });
    swap({ name: 'connected', device: 'home' });
    expect(names()).toEqual(['connected']);
    home('you');
    expect(nav.get()).toEqual({ tab: 'you', pages: [] });
    goTab('bots');
    expect(nav.get().tab).toBe('bots');
  });

  it('open a second text entry even when it looks like the first', () => {
    write({ title: 'Name', done: () => {} });
    write({ title: 'Name', done: () => {} });
    expect(names()).toEqual(['write', 'write']);
  });

  it('rise from the bottom only where something new is made', () => {
    expect(rises({ name: 'task' })).toBe(true);
    expect(rises({ name: 'describe' })).toBe(true);
    expect(rises({ name: 'agent', agent: 1 })).toBe(false);
  });
});

describe('a tap on a notification, a link or the Lock Screen', () => {
  it('opens the agent on its computer, over the Agents tab', () => {
    goTab('you');
    push({ name: 'look' });
    openDevice('work', 9);
    expect(settings.get().computer).toBe('work');
    expect(nav.get().tab).toBe('agents');
    expect(names()).toEqual(['agent']);
  });

  it('leaves the page alone when that agent is already in front', () => {
    openDevice('home', 9);
    const before = nav.get();
    openDevice('home', 9);
    expect(nav.get()).toBe(before);
  });

  it('opens the bot that asks, the plan limits and the pairing', () => {
    openBot('home', 3);
    expect(nav.get()).toMatchObject({ tab: 'bots', pages: [{ page: { name: 'botAsk', bot: 3 } }] });
    openLimits('home');
    expect(nav.get()).toMatchObject({ tab: 'you', pages: [{ page: { name: 'limits' } }] });
    openPairing('home');
    expect(nav.get().pages[1].page).toEqual({ name: 'scan', replace: 'home' });
  });

  it('ignores a computer that was removed from this phone', () => {
    openDevice('gone', 9);
    openBot('gone', 3);
    openLimits('gone');
    expect(nav.get()).toEqual({ tab: 'agents', pages: [] });
    expect(settings.get().computer).toBe('home');
  });
});

describe('the layers that draw the pages', () => {
  const entry = (key: number) => ({ key, page: { name: 'look' as const }, from: null });

  it('keep a closed page until it has left the screen', () => {
    const open = layered([], [entry(1), entry(2)]);
    expect(layered(open, [entry(1), entry(2)])).toBe(open);
    const closing = layered(open, [entry(1)]);
    expect(closing.map((layer: Layer) => [layer.key, layer.leaving])).toEqual([[1, false], [2, true]]);
    expect(closing[0]).toBe(open[0]);
    expect(without(closing, 2).map(layer => layer.key)).toEqual([1]);
  });

  it('say how far under the top each one is, not counting the ones that leave', () => {
    const layers = layered(layered([], [entry(1), entry(2), entry(3)]), [entry(1), entry(2)]);
    expect([1, 2, 3].map(key => depthOf(layers, key))).toEqual([1, 0, 0]);
  });
});

describe('the tab bar', () => {
  it('is the one of the system only where Liquid Glass exists', () => {
    expect(nativeBar('ios', '26.0')).toBe(true);
    expect(nativeBar('ios', '18.6')).toBe(false);
    expect(nativeBar('android', 36)).toBe(false);
  });

  it('maps each tab to its route and back', () => {
    for (const item of TABS) expect(tabAt(pathOf(item.tab))).toBe(item.tab);
    expect(tabAt('/new')).toBeNull();
  });

  it('shows the computer chosen, or the first one left', () => {
    const list = [paired('home'), paired('work')];
    expect(hereOf(list, 'work')).toBe(list[1]);
    expect(hereOf(list, 'gone')).toBe(list[0]);
    expect(hereOf([], null)).toBeNull();
  });
});

describe('what is on the screen', () => {
  afterEach(() => watching.set(null));

  it('keeps the open agent when the tab behind it steps back later', () => {
    const tabGone = watch({ device: 'home', agent: null });
    const pageGone = watch({ device: 'home', agent: 7 });
    tabGone();
    expect(watching.get()).toEqual({ device: 'home', agent: 7 });
    pageGone();
    expect(watching.get()).toBeNull();
  });
});
