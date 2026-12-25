import type { HomeInput } from '../src/core/home';
import { ago, awayFor, calmOf, connectionLine, deviceLine, fillText, leave, left, lineOf, lostKey, plansOf, rowsOf, sorted, timeOf, windowName } from '../src/core/home';
import type { AgentView, BotView, OrchestratorView, Overview, UsageEntry } from '../src/core/protocol';

jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function agent(id: number, state: AgentView['state'], extra: Partial<AgentView> = {}): AgentView {
  return { id, session: 's', name: `a${id}`, kind: 'claude', state, starting: false, activity: '', task: '', cwd: '/', project: 'p', color: '#fff', startedAt: 1, stateSince: id, turnStarted: null, lastTurn: null, branch: null, exit: null, ...extra };
}

function input(agents: AgentView[], extra: Partial<HomeInput> = {}): HomeInput {
  return { device: 'pc', agents, answered: new Map(), left: [], octo: null, bots: null, flows: [], whole: true, ...extra };
}

const overview = (agents: AgentView[]) => ({ agents }) as Overview;
const octo = (ids: number[]) => ({ online: true, enabled: true, decisions: ids.map(id => ({ id, agent: id, status: 'needsYou' })) }) as unknown as OrchestratorView;
const asking = (id: number, waiting: number) => ({ id, waiting }) as unknown as BotView;

describe('the Agents screen', () => {
  it('puts each agent in one place: who asks first and longest, who works, who finished, who rests', () => {
    const homed = sorted(input([agent(5, 'paused'), agent(2, 'paused'), agent(3, 'working'), agent(4, 'done'), agent(6, 'idle'), agent(7, 'exited'), agent(8, 'lost')]));
    expect(homed.needs.map(need => need.key)).toEqual(['a2', 'a5']);
    expect(homed.working.map(item => item.id)).toEqual([3]);
    expect(homed.ready.map(item => item.id)).toEqual([4]);
    expect(homed.resting.map(item => item.id)).toEqual([7, 6]);
    expect(homed.cut.map(item => item.id)).toEqual([8]);
  });

  it('counts a question once when Octo or a bot already carries it', () => {
    const homed = sorted(input([agent(1, 'paused'), agent(2, 'paused'), agent(3, 'paused')], { octo: octo([1]), bots: [asking(9, 2)] }));
    expect(homed.needs.map(need => need.key)).toEqual(['a3', 'octo', 'b9']);
  });

  it('moves an answered agent to work at once, and back when it asks again', () => {
    expect(sorted(input([agent(1, 'paused')], { answered: new Map([[1, 1]]) })).working).toHaveLength(1);
    expect(sorted(input([agent(1, 'paused', { stateSince: 50 })], { answered: new Map([[1, 1]]) })).needs).toHaveLength(1);
  });

  it('remembers the cut off agents left for later, and forgets them once they are gone', () => {
    left.set([]);
    const lost = agent(8, 'lost');
    leave('pc', [lost], [lost]);
    expect(left.get()).toEqual([lostKey('pc', lost)]);
    expect(sorted(input([lost], { left: left.get() })).resting).toHaveLength(1);
    expect(sorted(input([{ ...agent(9, 'lost'), left: true }])).resting).toHaveLength(1);
    leave('pc', [], []);
    expect(left.get()).toEqual([]);
  });

  it('shows two resting ones and says how many there are', () => {
    const rows = rowsOf(sorted(input([agent(1, 'idle'), agent(2, 'idle'), agent(3, 'idle')])));
    expect(rows[0]).toMatchObject({ type: 'section', title: 'Resting', note: 'See all 3', all: true });
    expect(rows.slice(1).map(row => row.type === 'agent' && row.last)).toEqual([false, true]);
  });

  it('says in one line how it all goes', () => {
    const title = (agents: AgentView[], phase: 'live' | 'offline' = 'live') => calmOf(phase, sorted(input(agents)), overview(agents), false);
    expect(title([agent(1, 'working'), agent(2, 'working')])).toEqual({ title: 'All going well', text: '2 are working. Nothing needs you.' });
    expect(title([agent(1, 'paused')])).toEqual({ title: '1 needs you', text: null });
    expect(title([agent(1, 'done')]).title).toBe('All done');
    expect(title([]).title).toBe('All quiet');
    expect(title([agent(1, 'lost')]).title).toBe('1 was cut off');
    expect(title([agent(1, 'working')], 'offline').title).toBe('Computer is away');
    expect(calmOf('connecting', sorted(input([])), null, false).title).toBe('One moment');
  });
});

describe('the line of an agent', () => {
  it('says what it does, what it did, or what it was doing when the computer left', () => {
    expect(lineOf(agent(1, 'working', { activity: 'Editing app.css' }), NOW)).toBe('Editing app.css');
    expect(lineOf(agent(1, 'working', { activity: 'Editing app.css' }), NOW, true)).toBe('Was editing app.css');
    expect(lineOf(agent(1, 'lost', { activity: 'Which branch do I use?' }), NOW)).toBe('Was working');
    expect(lineOf(agent(1, 'done', { changes: { files: 3, insertions: 1, deletions: 0 }, test: 'passed' }), NOW)).toBe('Done, 3 files changed, tests pass');
    expect(lineOf(agent(1, 'exited', { stateSince: NOW - 5 * MIN }), NOW)).toBe('Stopped 5 min ago');
    expect(lineOf(agent(1, 'idle'), NOW)).toBe('Waiting for a task');
  });

  it('counts from the start of the turn while it works, and nothing while it starts', () => {
    expect(timeOf(agent(1, 'working', { starting: true }), NOW)).toBe('');
    expect(timeOf(agent(1, 'working', { turnStarted: NOW - 2 * MIN, stateSince: NOW }), NOW)).toContain('2m');
    expect(timeOf(agent(1, 'idle', { stateSince: NOW - 127 * MIN }), NOW)).toBe('2h 07');
    expect(fillText(NOW + 80 * MIN, NOW)).toBe('Fills up again in 1h 20');
  });

  it('tells time in words', () => {
    expect([10, 5 * MIN, 120 * MIN, 30 * 60 * MIN, 72 * 60 * MIN].map(ago)).toEqual(['just now', '5 min ago', '2h ago', 'yesterday', '3 days ago']);
    expect(awayFor(NOW - 60 * MIN, NOW)).toBe('Away for 1 hour');
    expect(awayFor(undefined, NOW)).toBe('Away');
  });
});

describe('the plan of each code agent', () => {
  const plan = (kind: string, used: number[]): UsageEntry => ({ kind, windows: used.map((value, index) => ({ label: index ? 'week' : '5h', used: value, resetsAt: null })), credits: null, problem: null }) as UsageEntry;

  it('shows what is left of the tightest window, low when almost out', () => {
    expect(plansOf([plan('claude', [42, 76]), plan('codex', [94])])).toEqual([
      { kind: 'claude', text: '24%', share: 0.24, low: false },
      { kind: 'codex', text: '6%', share: expect.closeTo(0.06), low: true },
    ]);
  });

  it('shows the funds of a prepaid one, and nothing for one that has no limit', () => {
    expect(plansOf([{ kind: 'opencode', windows: [], credits: 18.4, problem: null } as UsageEntry, { kind: 'pi', windows: [], credits: null, problem: null } as UsageEntry])).toEqual([{ kind: 'opencode', text: '$18.40', share: null, low: false }]);
    expect(plansOf(null)).toEqual([]);
  });

  it('names the windows in plain words', () => {
    expect(['5h', 'week', 'month', 'opus'].map(windowName)).toEqual(['Now', 'This week', 'This month', 'opus']);
  });
});

describe('the line of a computer', () => {
  it('says who needs you there, or that it is away', () => {
    expect(deviceLine('live', overview([agent(1, 'paused')]))).toEqual({ text: '1 needs you', waiting: true });
    expect(deviceLine('live', overview([agent(1, 'paused')]), 3).text).toBe('3 need you');
    expect(deviceLine('live', overview([]))).toEqual({ text: 'All calm', waiting: false });
    expect(deviceLine('offline', overview([])).text).toBe('Away');
    expect(connectionLine('live', undefined, NOW)).toEqual({ text: 'On', on: true });
    expect(connectionLine('unpaired', undefined, NOW).text).toBe('Forgot this phone');
  });
});
