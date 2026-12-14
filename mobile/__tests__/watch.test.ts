import type { WatchModule } from '../modules/octo-watch';
import type { Device } from '../src/core/devices';
import { devices } from '../src/core/devices';
import type { LinkState } from '../src/core/link';
import type { AgentView, BotView, Decision, OrchestratorView, Overview, SpendReport } from '../src/core/protocol';
import { Store } from '../src/core/store';
import type { DeviceState, PlanContext, WatchAsk } from '../src/core/watch';
import {
  CONVERSATION_MS,
  FRESH_MS,
  MAX_AGENTS,
  MAX_BOTS,
  NOTES,
  PROBLEMS,
  PUBLISH_MS,
  SPEND_DAYS,
  WatchBridge,
  askOf,
  botsOf,
  plan,
  readSaved,
  requestsOf,
  saidIn,
  snapshotOf,
} from '../src/core/watch';

jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));
jest.mock('expo-notifications', () => ({ scheduleNotificationAsync: jest.fn(async () => 'id') }));

const NOW = 10_000_000;

function agent(part: Partial<AgentView>): AgentView {
  return {
    id: 4,
    session: 'main:4',
    name: 'fix-login',
    kind: 'codex',
    state: 'working',
    starting: false,
    activity: 'Testing',
    task: 'Fix the login',
    cwd: '/w/site',
    project: 'Site',
    color: '#e85eb6',
    startedAt: 10,
    stateSince: NOW - 1000,
    turnStarted: NOW - 2000,
    lastTurn: null,
    branch: null,
    exit: null,
    ...part,
  };
}

function overview(agents: AgentView[], part: Partial<Overview> = {}): Overview {
  return { host: 'pc', now: NOW, session: 'main', sessions: [], agents, whereDir: '/w', dirs: {}, worktree: false, kinds: ['codex'], ...part };
}

function decision(part: Partial<Decision>): Decision {
  return {
    id: 9,
    agent: 4,
    name: 'fix-login',
    kind: 'codex',
    session: 'main:4',
    project: 'Site',
    since: NOW - 60_000,
    status: 'needsYou',
    question: 'Read README.md?',
    context: [],
    tool: { name: 'Read', detail: 'README.md' },
    suggestion: null,
    tag: null,
    problem: null,
    ...part,
  };
}

function octo(decisions: Decision[], part: Partial<OrchestratorView> = {}): OrchestratorView {
  return {
    online: true,
    enabled: true,
    mode: 'moderate',
    projects: [],
    primary: 'claude',
    secondary: null,
    primaryModel: null,
    secondaryModel: null,
    engines: [],
    decisions,
    handled: [],
    handledToday: 0,
    handledByProject: [],
    chat: [],
    thinking: false,
    problem: null,
    ...part,
  };
}

function bot(part: Partial<BotView>): BotView {
  return {
    id: 1,
    name: 'Nightly QA',
    instructions: '',
    agent: 'claude',
    folder: '/w/octo',
    autonomy: 'folderOnly',
    effectiveAutonomy: 'folderOnly',
    triggers: { manual: true, schedules: [{ kind: 'daily', at: 1380 }] },
    spentToday: 0,
    enabled: true,
    nextDue: NOW + 3_600_000,
    running: false,
    history: [],
    ...part,
  };
}

const PC: Device = { id: 'pc1', url: 'https://a.octo.marujo.dev', key: 'k', name: 'Studio PC', addedAt: 1, prefs: { who: null, worktree: false, bypass: false } };
const MAC: Device = { ...PC, id: 'mac', name: 'MacBook' };

function state(part: Partial<DeviceState> = {}): DeviceState {
  return { device: PC, phase: 'live', overview: overview([agent({})]), usage: null, octo: null, bots: null, spend: null, ...part };
}

function context(part: Partial<PlanContext> = {}): PlanContext {
  return { linked: true, states: [state()], sent: new Set(), now: NOW, ...part };
}

describe('the snapshot sent to the watch', () => {
  it('carries nothing until the phone confirms the link', () => {
    const snapshot = snapshotOf({ linked: false, selected: null, states: [state()] }, NOW);
    expect(snapshot.linked).toBe(false);
    expect(snapshot.devices).toEqual([]);
    expect(snapshot.agents).toEqual([]);
    expect(snapshot.device).toBeNull();
  });

  it('lists who needs you first, then the working agents, and stays bounded', () => {
    const many = Array.from({ length: MAX_AGENTS + 5 }, (_, id) => agent({ id: id + 10, state: 'done' }));
    const list = [...many, agent({ id: 1, kind: 'terminal', state: 'working' }), agent({ id: 2, state: 'paused' })];
    const snapshot = snapshotOf({ linked: true, selected: null, states: [state({ overview: overview(list) })] }, NOW);
    expect(snapshot.agents).toHaveLength(MAX_AGENTS);
    expect(snapshot.agents[0]).toEqual(expect.objectContaining({ id: 2, state: 'needs', talks: true }));
    expect(snapshot.agents[1]).toEqual(expect.objectContaining({ id: 1, state: 'working', talks: false }));
    expect(snapshot.counts).toEqual({ agents: list.length, working: 1, needs: 1, bots: 0 });
  });

  it('shows the chosen computer and falls back to a connected one', () => {
    const states = [state({ device: MAC, phase: 'offline', overview: null }), state()];
    expect(snapshotOf({ linked: true, selected: null, states }, NOW).device).toBe('pc1');
    const picked = snapshotOf({ linked: true, selected: 'mac', states }, NOW);
    expect(picked.device).toBe('mac');
    expect(picked.devices).toEqual([
      { id: 'mac', name: 'MacBook', phase: 'offline' },
      { id: 'pc1', name: 'Studio PC', phase: 'live' },
    ]);
  });

  it('reads the focus from the phone mute and the quiet kinds from the computer', () => {
    const mutes = [{ target: { kind: 'channel' as const, value: 'phone' as const }, until: NOW + 3_600_000 }];
    const focused = snapshotOf({ linked: true, selected: null, states: [state({ overview: overview([], { mutes, quiet: ['finished'] }) })] }, NOW);
    expect([focused.focused, focused.focusUntil, focused.quiet]).toEqual([true, NOW + 3_600_000, ['finished']]);
    const expired = snapshotOf({ linked: true, selected: null, states: [state({ overview: overview([], { mutes: [{ ...mutes[0], until: NOW - 1 }] }) })] }, NOW);
    expect(expired.focused).toBe(false);
  });

  it('sums the last seven days of spend and keeps one usage window per agent', () => {
    const days = Array.from({ length: 10 }, (_, at) => ({ day: `2026-12-${String(at + 5).padStart(2, '0')}`, cost: 1_000_000, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, unpriced: false, runs: 1 }));
    const report = { from: '2026-12-05', to: '2026-12-14', days } as unknown as SpendReport;
    const usage = [
      { kind: 'claude' as const, windows: [{ label: '5h', used: 72.4, resetsAt: NOW + 7_200_000 }], credits: null, problem: null },
      { kind: 'codex' as const, windows: [], credits: null, problem: 'signed out' },
    ];
    const snapshot = snapshotOf({ linked: true, selected: null, states: [state({ spend: report, usage })] }, NOW);
    expect(snapshot.spend).toEqual({ total: SPEND_DAYS * 1_000_000, from: '2026-12-08', to: '2026-12-14', days: Array(SPEND_DAYS).fill(1_000_000) });
    expect(snapshot.usage).toEqual([{ kind: 'claude', name: 'Claude', window: '5h', used: 72, resetsAt: NOW + 7_200_000 }]);
  });
});

describe('the requests on the watch', () => {
  it('lets the watch answer only short, fresh, identified requests and sends the rest to the phone', () => {
    const agents = [agent({ id: 4, state: 'paused' }), agent({ id: 5, state: 'paused' }), agent({ id: 6, state: 'paused' }), agent({ id: 7, state: 'paused' }), agent({ id: 8, state: 'paused' })];
    const decisions = [
      decision({ id: 1, agent: 4 }),
      decision({ id: 2, agent: 5, tool: { name: 'Edit', detail: 'src/app.ts' } }),
      decision({ id: 3, agent: 6, since: NOW - FRESH_MS - 1 }),
      decision({ id: 4, agent: 7, tool: { name: 'Bash', detail: 'x'.repeat(200) } }),
    ];
    const found = requestsOf(overview(agents), octo(decisions), null, NOW);
    const byAgent = new Map(found.map(request => [request.agent, request]));
    expect(byAgent.get(4)).toEqual(expect.objectContaining({ kind: 'decision', decision: 1, onWatch: true, question: 'Read README.md?', detail: 'README.md' }));
    expect(byAgent.get(5)).toEqual(expect.objectContaining({ onWatch: false, note: NOTES.change }));
    expect(byAgent.get(6)).toEqual(expect.objectContaining({ onWatch: false, note: NOTES.stale }));
    expect(byAgent.get(7)).toEqual(expect.objectContaining({ onWatch: false, note: NOTES.long }));
    expect(byAgent.get(8)).toEqual(expect.objectContaining({ kind: 'agent', decision: null, onWatch: false, note: NOTES.open }));
    expect(byAgent.get(7)!.detail.length).toBeLessThanOrEqual(80);
  });

  it('ignores the decisions of an Octo that is off and lists a bot waiting for approval for the phone', () => {
    const found = requestsOf(overview([agent({ state: 'paused' })]), octo([decision({})], { enabled: false }), [bot({ id: 3, name: 'PR reviewer', waiting: NOW - 5 })], NOW);
    expect(found.map(request => [request.kind, request.onWatch])).toEqual([
      ['agent', false],
      ['bot', false],
    ]);
    expect(found[1]).toEqual(expect.objectContaining({ bot: 3, name: 'PR reviewer', note: NOTES.bot, project: 'octo' }));
  });
});

describe('the bots on the watch', () => {
  it('put the ones waiting for you first, then the running ones, then the next to run, and stay bounded', () => {
    const list = [
      bot({ id: 1, nextDue: NOW + 9 }),
      bot({ id: 2, enabled: false }),
      bot({ id: 3, running: true }),
      bot({ id: 4, waiting: NOW }),
      bot({ id: 5, nextDue: NOW + 1 }),
      ...Array.from({ length: MAX_BOTS }, (_, at) => bot({ id: 100 + at, enabled: false })),
    ];
    const shown = botsOf(list, NOW);
    expect(shown).toHaveLength(MAX_BOTS);
    expect(shown.slice(0, 5).map(entry => [entry.id, entry.state])).toEqual([
      [4, 'needs'],
      [3, 'running'],
      [5, 'idle'],
      [1, 'idle'],
      [2, 'paused'],
    ]);
  });

  it('show the last run with its result and how long it took', () => {
    const [shown] = botsOf([bot({ last: { at: 5, result: 'passed', note: '', summary: '28 tests passed\nall green', duration: 192_000, unpriced: false } })], NOW);
    expect(shown.last).toEqual({ result: 'passed', text: '28 tests passed', duration: 192_000, at: 5 });
    expect(shown.project).toBe('octo');
  });
});

describe('what the watch asks', () => {
  it('reads only well formed asks', () => {
    expect(askOf('not json')).toBeNull();
    expect(askOf('{"type":"answer","id":"a","device":"pc1","decision":-1,"allow":true}')).toBeNull();
    expect(askOf(`{"type":"runBot","id":"${'x'.repeat(65)}","device":"pc1","bot":1}`)).toBeNull();
    expect(askOf('{"type":"quiet","id":"q","device":"pc1","kind":"everything","quiet":true}')).toBeNull();
    expect(askOf('{"type":"focus","id":"f","device":"pc1","until":null}')).toEqual({ type: 'focus', id: 'f', device: 'pc1', until: null });
    expect(askOf('{"type":"open","device":"pc1","agent":4}')).toEqual({ type: 'open', device: 'pc1', agent: 4 });
    expect(askOf('{"type":"link"}')).toEqual({ type: 'link' });
  });

  it('is refused before the link and while the computer is away', () => {
    const ask: WatchAsk = { type: 'runBot', id: 'r1', device: 'pc1', bot: 1 };
    expect(plan(ask, context({ linked: false }))).toEqual({ kind: 'fail', id: 'r1', problem: PROBLEMS.unlinked });
    expect(plan(ask, context({ states: [state({ phase: 'offline' })] }))).toEqual({ kind: 'fail', id: 'r1', problem: PROBLEMS.offline });
    expect(plan(ask, context({ states: [] }))).toEqual({ kind: 'fail', id: 'r1', problem: PROBLEMS.unknown });
    expect(plan({ type: 'refresh' }, context({ linked: false }))).toEqual({ kind: 'ignore' });
    expect(plan({ type: 'link' }, context({ linked: false }))).toEqual({ kind: 'link' });
  });

  it('answers a request with the same messages as the phone and refuses one that left or belongs on the phone', () => {
    const states = [state({ overview: overview([agent({ state: 'paused' }), agent({ id: 5, state: 'paused' })]), octo: octo([decision({}), decision({ id: 2, agent: 5, tool: { name: 'Write', detail: 'a.ts' } })]) })];
    expect(plan({ type: 'answer', id: 'a', device: 'pc1', decision: 9, allow: true }, context({ states }))).toEqual({ kind: 'send', id: 'a', device: 'pc1', messages: [{ type: 'orchestratorAnswer', decision: 9, how: 'allow' }] });
    expect(plan({ type: 'answer', id: 'b', device: 'pc1', decision: 9, allow: false }, context({ states }))).toEqual({
      kind: 'send',
      id: 'b',
      device: 'pc1',
      messages: [{ type: 'orchestratorAnswer', decision: 9, how: 'keys', keys: ['Escape'] }],
    });
    expect(plan({ type: 'answer', id: 'c', device: 'pc1', decision: 2, allow: true }, context({ states }))).toEqual({ kind: 'fail', id: 'c', problem: PROBLEMS.phoneOnly });
    expect(plan({ type: 'answer', id: 'd', device: 'pc1', decision: 77, allow: true }, context({ states }))).toEqual({ kind: 'fail', id: 'd', problem: PROBLEMS.gone });
  });

  it('never sends the same ask twice', () => {
    expect(plan({ type: 'runBot', id: 'r1', device: 'pc1', bot: 1 }, context({ sent: new Set(['r1']) }))).toEqual({ kind: 'repeat', id: 'r1' });
  });

  it('runs a bot that is not running and asks for the list again', () => {
    const states = [state({ bots: [bot({ id: 1 }), bot({ id: 2, running: true })] })];
    expect(plan({ type: 'runBot', id: 'r', device: 'pc1', bot: 1 }, context({ states }))).toEqual({ kind: 'send', id: 'r', device: 'pc1', messages: [{ type: 'runBot', id: 1 }, { type: 'bots' }] });
    expect(plan({ type: 'runBot', id: 's', device: 'pc1', bot: 2 }, context({ states }))).toEqual({ kind: 'fail', id: 's', problem: PROBLEMS.running });
    expect(plan({ type: 'runBot', id: 't', device: 'pc1', bot: 3 }, context({ states }))).toEqual({ kind: 'fail', id: 't', problem: PROBLEMS.noBot });
  });

  it('sends a dictated message only to the same session of a live agent', () => {
    const ask: WatchAsk = { type: 'say', id: 's', device: 'pc1', agent: 4, session: 'main:4', text: '  Summarize only the API changes.  ' };
    expect(plan(ask, context())).toEqual({ kind: 'send', id: 's', device: 'pc1', messages: [{ type: 'enqueue', agent: 4, text: 'Summarize only the API changes.', now: true }] });
    expect(plan({ ...ask, session: 'main:9' }, context())).toEqual({ kind: 'fail', id: 's', problem: PROBLEMS.ended });
    expect(plan({ ...ask, text: '   ' }, context())).toEqual({ kind: 'fail', id: 's', problem: PROBLEMS.empty });
    expect(plan(ask, context({ states: [state({ overview: overview([agent({ state: 'exited' })]) })] }))).toEqual({ kind: 'fail', id: 's', problem: PROBLEMS.ended });
  });

  it('tells Octo only when it can take a message', () => {
    const ask: WatchAsk = { type: 'tellOcto', id: 'o', device: 'pc1', text: 'Status?' };
    expect(plan(ask, context({ states: [state({ octo: octo([]) })] }))).toEqual({ kind: 'send', id: 'o', device: 'pc1', messages: [{ type: 'orchestratorChat', text: 'Status?' }] });
    expect(plan(ask, context({ states: [state({ octo: octo([], { thinking: true }) })] }))).toEqual({ kind: 'fail', id: 'o', problem: PROBLEMS.octo });
  });

  it('turns focus into a timed phone mute and the alert kinds into quiet ones', () => {
    const phone = { kind: 'channel', value: 'phone' };
    expect(plan({ type: 'focus', id: 'f', device: 'pc1', until: NOW + 1 }, context())).toEqual({ kind: 'send', id: 'f', device: 'pc1', messages: [{ type: 'mute', target: phone, until: NOW + 1 }] });
    expect(plan({ type: 'focus', id: 'g', device: 'pc1', until: null }, context())).toEqual({ kind: 'send', id: 'g', device: 'pc1', messages: [{ type: 'unmute', target: phone }] });
    expect(plan({ type: 'focus', id: 'h', device: 'pc1', until: NOW }, context())).toEqual({ kind: 'fail', id: 'h', problem: PROBLEMS.past });
    expect(plan({ type: 'quiet', id: 'q', device: 'pc1', kind: 'finished', quiet: true }, context())).toEqual({ kind: 'send', id: 'q', device: 'pc1', messages: [{ type: 'quiet', kind: 'finished', quiet: true }] });
  });

  it('asks the computer for the conversation of a live agent', () => {
    expect(plan({ type: 'conversation', device: 'pc1', agent: 4 }, context())).toEqual({ kind: 'ask', device: 'pc1', agent: 4, message: { type: 'chat', agent: 4, session: 'main:4', from: 0 } });
    expect(plan({ type: 'conversation', device: 'pc1', agent: 99 }, context())).toEqual({ kind: 'ignore' });
  });

  it('reads the last thing the agent said', () => {
    expect(saidIn([{ kind: 'user', text: 'hi' }, { kind: 'text', text: 'Tests done. Want a summary?' }, { kind: 'step', id: '1', tool: 'Read', detail: 'a', body: [] }])).toBe('Tests done. Want a summary?');
    expect(saidIn([])).toBeNull();
  });

  it('keeps only a link and a chosen computer', () => {
    expect(readSaved({ linked: true, selected: 'pc1', key: 'secret' })).toEqual({ linked: true, selected: 'pc1' });
    expect(readSaved(null)).toEqual({ linked: false, selected: null });
  });
});

type FakeLink = {
  id: string;
  store: Store<LinkState>;
  sent: unknown[];
  send(message: unknown): void;
  listen(): () => void;
  reconnectNow: jest.Mock;
};

function fakeLink(id: string, phase: LinkState['phase'], over: Overview | null): FakeLink {
  const sent: unknown[] = [];
  return {
    id,
    store: new Store<LinkState>({ phase, overview: over, usage: null, skew: 0 }),
    sent,
    send: message => sent.push(message),
    listen: () => () => undefined,
    reconnectNow: jest.fn(),
  };
}

function bridgeWith(links: FakeLink[], confirm = jest.fn()) {
  const published: string[] = [];
  const told: string[] = [];
  const native: WatchModule = {
    publish: text => published.push(text),
    send: text => told.push(text),
    drain: () => [],
    addListener: jest.fn() as unknown as WatchModule['addListener'],
  };
  const kept = jest.fn();
  const opened = jest.fn();
  const store = new Store(new Map(links.map(link => [link.id, link])) as unknown as ReadonlyMap<string, never>);
  const bridge = new WatchBridge(native, { store } as never, confirm, opened, kept);
  return { bridge, published, told, kept, opened };
}

describe('the bridge to the watch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    devices.set([PC, MAC]);
  });

  afterEach(() => {
    jest.useRealTimers();
    devices.set([]);
  });

  it('links only after the person confirms on the phone, then sends the computer', () => {
    const pc = fakeLink('pc1', 'live', overview([agent({})]));
    const confirm = jest.fn();
    const { bridge, published, kept } = bridgeWith([pc], confirm);
    bridge.receive('{"type":"refresh"}', NOW);
    expect(published).toEqual([]);
    bridge.receive('{"type":"link"}', NOW);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(published).toEqual([]);
    confirm.mock.calls[0][0]();
    expect(kept).toHaveBeenLastCalledWith({ linked: true, selected: null });
    const snapshot = JSON.parse(published[published.length - 1]);
    expect([snapshot.linked, snapshot.device, snapshot.agents.length]).toEqual([true, 'pc1', 1]);
    expect(pc.sent).toEqual([{ type: 'orchestrator' }, { type: 'bots' }, { type: 'spend', days: SPEND_DAYS }]);
  });

  it('sends an ask once, reports it, and repeats the report without sending again', () => {
    const pc = fakeLink('pc1', 'live', overview([agent({})]));
    const { bridge, told } = bridgeWith([pc]);
    bridge.restore({ linked: true, selected: null });
    const ask = '{"type":"say","id":"m1","device":"pc1","agent":4,"session":"main:4","text":"Summarize"}';
    bridge.receive(ask, NOW);
    bridge.receive(ask, NOW);
    expect(pc.sent).toEqual([{ type: 'enqueue', agent: 4, text: 'Summarize', now: true }]);
    expect(told.map(text => JSON.parse(text))).toEqual([
      { type: 'done', id: 'm1', ok: true, problem: null },
      { type: 'done', id: 'm1', ok: true, problem: null },
    ]);
  });

  it('reports a failure so the watch keeps the draft', () => {
    const pc = fakeLink('pc1', 'offline', overview([agent({})]));
    const { bridge, told } = bridgeWith([pc]);
    bridge.restore({ linked: true, selected: null });
    bridge.receive('{"type":"say","id":"m2","device":"pc1","agent":4,"session":"main:4","text":"Hi"}', NOW);
    expect(pc.sent).toEqual([]);
    expect(JSON.parse(told[0])).toEqual({ type: 'done', id: 'm2', ok: false, problem: PROBLEMS.offline });
  });

  it('answers a conversation from the chat of the computer or, after a while, without text', () => {
    const pc = fakeLink('pc1', 'live', overview([agent({})]));
    const { bridge, told } = bridgeWith([pc]);
    bridge.restore({ linked: true, selected: null });
    bridge.receive('{"type":"conversation","device":"pc1","agent":4}', NOW);
    bridge.hear('pc1', { type: 'chat', agent: 4, session: 'main:4', next: 2, reset: true, items: [{ kind: 'text', text: 'Done.' }] });
    expect(JSON.parse(told[0])).toEqual({ type: 'conversation', device: 'pc1', agent: 4, text: 'Done.' });
    bridge.receive('{"type":"conversation","device":"pc1","agent":4}', NOW);
    jest.advanceTimersByTime(CONVERSATION_MS);
    expect(JSON.parse(told[1])).toEqual({ type: 'conversation', device: 'pc1', agent: 4, text: null });
  });

  it('publishes at most every few seconds and only when something changed', () => {
    const pc = fakeLink('pc1', 'live', overview([agent({})]));
    const { bridge, published } = bridgeWith([pc]);
    bridge.restore({ linked: true, selected: null });
    bridge.publish(NOW);
    bridge.publish(NOW + 1);
    expect(published).toHaveLength(1);
    bridge.hear('pc1', { type: 'bots', bots: [bot({})] });
    bridge.hear('pc1', { type: 'bots', bots: [bot({}), bot({ id: 2 })] });
    jest.advanceTimersByTime(PUBLISH_MS);
    expect(published).toHaveLength(2);
    expect(JSON.parse(published[1]).bots).toHaveLength(2);
  });

  it('wakes a dropped computer when the watch asks to reconnect, and opens a request on the phone', () => {
    const mac = fakeLink('mac', 'offline', null);
    const { bridge, opened } = bridgeWith([mac]);
    bridge.restore({ linked: true, selected: 'mac' });
    bridge.receive('{"type":"refresh"}', NOW);
    expect(mac.reconnectNow).toHaveBeenCalled();
    bridge.receive('{"type":"open","device":"mac","agent":4}', NOW);
    expect(opened).toHaveBeenCalledWith('mac', 4);
  });
});
