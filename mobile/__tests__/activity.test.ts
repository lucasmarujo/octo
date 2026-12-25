import type { ActivityPhase, LiveActivityModule, RunningActivity } from '../modules/octo-activity';
import type { Followed } from '../src/core/activity';
import { agentLink, AUTO_MAX, followable, following, LiveActivities, PENDING_MS, plan, shownOf, toFollow } from '../src/core/activity';
import type { AgentView, Overview } from '../src/core/protocol';
import { THEMES } from '../src/theme/tokens';

jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));

declare const __dirname: string;

const { readFileSync } = jest.requireActual<{ readFileSync(path: string, encoding: 'utf8'): string }>('fs');
const { join } = jest.requireActual<{ join(...segments: string[]): string }>('path');

const NOW = 100_000;
const HOURS_8 = 8 * 60 * 60 * 1000;

function agent(part: Partial<AgentView>): AgentView {
  return {
    id: 4,
    session: 'main',
    name: 'fix-login',
    kind: 'claude',
    state: 'working',
    starting: false,
    activity: '',
    task: '',
    cwd: '/w',
    project: 'octo',
    color: '#e85eb6',
    startedAt: 10,
    stateSince: 50,
    turnStarted: 40,
    lastTurn: null,
    branch: null,
    exit: null,
    ...part,
  };
}

function overview(agents: AgentView[], follows: number[] | null = [4]): Overview {
  return {
    host: 'pc',
    now: NOW,
    session: 'main',
    sessions: [],
    agents,
    whereDir: '/w',
    dirs: {},
    worktree: false,
    kinds: ['claude'],
    ...(follows ? { follows: follows.map(id => ({ agent: id, until: NOW + HOURS_8 })) } : {}),
  };
}

function device(agents: AgentView[], follows: number[] | null = [4], phase: Followed['phase'] = 'live'): Followed {
  return { device: 'pc1', phase, overview: overview(agents, follows) };
}

function running(part: Partial<RunningActivity> = {}): RunningActivity {
  return { id: 'a1', device: 'pc1', agent: 4, phase: 'working', since: 40, ...part };
}

function native(list: RunningActivity[] = [], enabled = true) {
  const calls: unknown[][] = [];
  const module: LiveActivityModule = {
    enabled: () => enabled,
    list: () => list,
    start: (device: string, agent: number, phase: ActivityPhase, since: number, until: number | null) => {
      calls.push(['start', device, agent, phase, since, until]);
      return enabled ? 'new' : null;
    },
    update: async (id: string, phase: ActivityPhase, since: number, until: number | null) => {
      calls.push(['update', id, phase, since, until]);
    },
    end: async (id: string, phase: ActivityPhase, since: number, until: number | null, linger: boolean) => {
      calls.push(['end', id, phase, since, until, linger]);
    },
  };
  return { module, calls };
}

describe('the state a Live Activity shows', () => {
  it('counts a working or waiting agent from the start of its turn', () => {
    expect(shownOf(agent({}), true, NOW)).toEqual({ phase: 'working', since: 40, until: null });
    expect(shownOf(agent({ starting: true, state: 'idle' }), true, NOW)).toEqual({ phase: 'working', since: 40, until: null });
    expect(shownOf(agent({ state: 'paused' }), true, NOW)).toEqual({ phase: 'waiting', since: 40, until: null });
    expect(shownOf(agent({ turnStarted: null }), true, NOW).since).toBe(50);
  });

  it('ends the task with its duration when the agent finishes, stops or is lost', () => {
    for (const state of ['done', 'idle', 'exited'] as const) {
      expect(shownOf(agent({ state, stateSince: 90 }), true, NOW)).toEqual({ phase: 'done', since: 40, until: 90 });
    }
    expect(shownOf(agent({ state: 'lost', stateSince: 90 }), true, NOW)).toEqual({ phase: 'stale', since: 40, until: 90 });
    expect(shownOf(undefined, true, NOW)).toEqual({ phase: 'stale', since: NOW, until: NOW });
  });

  it('says there is no update while the computer cannot be reached', () => {
    expect(shownOf(agent({ state: 'paused' }), false, NOW)).toEqual({ phase: 'stale', since: 40, until: null });
  });

  it('is offered only for a task in progress on a computer that knows how to follow', () => {
    expect(followable(overview([]), agent({}))).toBe(true);
    expect(followable(overview([]), agent({ state: 'paused' }))).toBe(true);
    expect(followable(overview([]), agent({ state: 'done' }))).toBe(false);
    expect(followable(overview([], null), agent({}))).toBe(false);
    expect(followable(null, agent({}))).toBe(false);
  });

  it('follows a session only until the eight hours run out', () => {
    const shown = overview([]);
    expect(following(shown, 4, NOW)).toBe(true);
    expect(following(shown, 4, NOW + HOURS_8)).toBe(false);
    expect(following(shown, 5, NOW)).toBe(false);
  });
});

describe('planning the activities', () => {
  const none = new Set<string>();

  it('starts one activity per followed session while the app is open, and none in the background', () => {
    expect(plan([device([agent({})])], [], none, none, true, NOW)).toEqual([
      { kind: 'start', device: 'pc1', agent: 4, shown: { phase: 'working', since: 40, until: null } },
    ]);
    expect(plan([device([agent({})])], [], none, none, false, NOW)).toEqual([]);
    expect(plan([device([agent({})], [4], 'connecting')], [], none, none, true, NOW)).toEqual([]);
    expect(plan([device([agent({})])], [running()], none, none, true, NOW)).toEqual([]);
  });

  it('updates the activity only when what it shows changed', () => {
    expect(plan([device([agent({ state: 'paused' })])], [running()], none, none, true, NOW)).toEqual([
      { kind: 'update', id: 'a1', shown: { phase: 'waiting', since: 40, until: null } },
    ]);
  });

  it('shows the finished task a few moments, then ends it and stops following', () => {
    expect(plan([device([agent({ state: 'done', stateSince: 90 })])], [running()], none, none, true, NOW)).toEqual([
      { kind: 'end', id: 'a1', shown: { phase: 'done', since: 40, until: 90 }, linger: true },
      { kind: 'unfollow', device: 'pc1', agent: 4 },
    ]);
  });

  it('ends at once when the user stops following, from the phone or the CLI', () => {
    expect(plan([device([agent({})], [])], [running()], none, none, true, NOW)).toEqual([
      { kind: 'end', id: 'a1', shown: { phase: 'working', since: 40, until: null }, linger: false },
    ]);
    const justStarted = new Set(['pc1#4']);
    expect(plan([device([agent({})], [])], [running()], justStarted, justStarted, true, NOW)).toEqual([]);
  });

  it('marks the activity without update when the computer drops, and ends it when the computer is forgotten', () => {
    expect(plan([device([agent({})], [4], 'offline')], [running()], none, none, true, NOW)).toEqual([
      { kind: 'update', id: 'a1', shown: { phase: 'stale', since: 40, until: null } },
    ]);
    expect(plan([{ device: 'pc1', phase: 'offline', overview: null }], [running()], none, none, true, NOW)).toEqual([
      { kind: 'update', id: 'a1', shown: { phase: 'stale', since: 40, until: null } },
    ]);
    expect(plan([{ device: 'pc1', phase: 'connecting', overview: null }], [running()], none, none, true, NOW)).toEqual([]);
    expect(plan([], [running()], none, none, true, NOW)).toEqual([
      { kind: 'end', id: 'a1', shown: { phase: 'stale', since: 40, until: NOW }, linger: false },
    ]);
  });

  it('stops following when the user dismissed the activity or the task ended while away', () => {
    expect(plan([device([agent({})])], [], new Set(['pc1#4']), none, true, NOW)).toEqual([{ kind: 'unfollow', device: 'pc1', agent: 4 }]);
    expect(plan([device([agent({ state: 'done' })])], [], none, none, true, NOW)).toEqual([{ kind: 'unfollow', device: 'pc1', agent: 4 }]);
    expect(plan([device([])], [], none, none, true, NOW)).toEqual([{ kind: 'unfollow', device: 'pc1', agent: 4 }]);
  });
});

describe('the activities on the phone', () => {
  it('falls back to notifications when Live Activities are off or missing', () => {
    expect(new LiveActivities(null, jest.fn()).supported()).toBe(false);
    const off = native([], false);
    const activities = new LiveActivities(off.module, jest.fn());
    expect(activities.supported()).toBe(true);
    expect(activities.begin('pc1', agent({}), NOW)).toBe(false);
  });

  it('starts once for a session and keeps it while the computer learns about the follow', async () => {
    const wire = native();
    const unfollow = jest.fn();
    const activities = new LiveActivities(wire.module, unfollow);
    expect(activities.begin('pc1', agent({}), NOW)).toBe(true);
    expect(wire.calls).toEqual([['start', 'pc1', 4, 'working', 40, null]]);
    const shown = native([running({ id: 'new' })]);
    const later = new LiveActivities(shown.module, unfollow);
    later.begin('pc1', agent({}), NOW);
    expect(shown.calls).toEqual([]);
    await activities.reconcile([device([agent({})], [])], true, NOW + 1);
    expect(unfollow).not.toHaveBeenCalled();
  });

  it('ends a finished task once even while the last moments are still showing', async () => {
    const wire = native([running()]);
    const unfollow = jest.fn();
    const activities = new LiveActivities(wire.module, unfollow);
    const finished = [device([agent({ state: 'done', stateSince: 90 })])];
    await Promise.all([activities.reconcile(finished, true, NOW), activities.reconcile(finished, true, NOW)]);
    expect(wire.calls.filter(call => call[0] === 'end')).toEqual([['end', 'a1', 'done', 40, 90, true]]);
    expect(unfollow).toHaveBeenCalledWith('pc1', 4);
  });

  it('lets the pending window pass before ending an activity the computer never followed', async () => {
    const wire = native();
    const activities = new LiveActivities(wire.module, jest.fn());
    activities.begin('pc1', agent({}), NOW);
    const started = native([running({ id: 'new' })]);
    Object.assign(wire.module, { list: started.module.list });
    await activities.reconcile([device([agent({})], [])], true, NOW + PENDING_MS);
    expect(wire.calls.pop()).toEqual(['end', 'new', 'working', 40, null, false]);
  });
});

describe('showing working agents by itself', () => {
  const none: ReadonlySet<string> = new Set();

  it('offers the newest working agents, up to the room that is left', () => {
    const agents = [1, 2, 3, 4, 5].map(id => agent({ id, turnStarted: id * 10 }));
    expect(toFollow([device(agents, [])], [], none, NOW).map(item => item.agent.id)).toEqual([5, 4, 3]);
    expect(toFollow([device(agents, [])], [running({ agent: 9 })], none, NOW)).toHaveLength(AUTO_MAX - 1);
    expect(toFollow([device(agents, [])], [7, 8, 9].map(id => running({ agent: id })), none, NOW)).toEqual([]);
  });

  it('leaves out terminals, agents at rest, the ones already followed, computers away and turns already offered', () => {
    const offered = (part: Partial<AgentView>, follows: number[] = [], phase: Followed['phase'] = 'live') => toFollow([device([agent(part)], follows, phase)], [], none, NOW).length;
    expect(offered({})).toBe(1);
    expect(offered({ kind: 'terminal' })).toBe(0);
    expect(offered({ state: 'done' })).toBe(0);
    expect(offered({}, [4])).toBe(0);
    expect(offered({}, [], 'connecting')).toBe(0);
    const [first] = toFollow([device([agent({})], [])], [], none, NOW);
    expect(toFollow([device([agent({})], [])], [], new Set([first.key]), NOW)).toEqual([]);
    expect(toFollow([device([agent({ turnStarted: 90 })], [])], [], new Set([first.key]), NOW)).toHaveLength(1);
  });

  it('asks the computer to follow once for each turn', () => {
    const wire = native();
    const activities = new LiveActivities(wire.module, jest.fn());
    const follow = jest.fn();
    activities.followWorking([device([agent({})], [])], NOW, follow);
    activities.followWorking([device([agent({})], [])], NOW, follow);
    expect(follow.mock.calls).toEqual([['pc1', 4]]);
    expect(wire.calls).toHaveLength(1);
  });
});

describe('opening a session from the activity', () => {
  it('reads the session to open from the link of the activity', () => {
    expect(agentLink('octo://agent?device=pc1&agent=4')).toEqual({ device: 'pc1', agent: 4 });
    expect(agentLink('octo://agent?device=pc1&agent=x')).toBeNull();
    expect(agentLink('octo://agent?agent=4')).toBeNull();
    expect(agentLink('https://agent?device=pc1&agent=4')).toBeNull();
    expect(agentLink('octo://other?device=pc1&agent=4')).toBeNull();
    expect(agentLink(null)).toBeNull();
  });
});

describe('the native activity', () => {
  const root = join(__dirname, '..');
  const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');

  it('declares the same attributes in the app and in the widget', () => {
    expect(read('targets/activity/OctoActivityAttributes.swift')).toBe(read('modules/octo-activity/ios/OctoActivityAttributes.swift'));
  });

  it('paints the island with the colors of the Octo theme', () => {
    const widget = read('targets/activity/OctoActivityWidget.swift');
    const hex = (name: string) => {
      const found = widget.match(new RegExp(`static let ${name} = Color\\(red: 0x(..) / 255, green: 0x(..) / 255, blue: 0x(..) / 255\\)`));
      return found ? `#${found.slice(1).join('')}` : null;
    };
    const octo = THEMES.octo;
    expect([hex('accent'), hex('waiting'), hex('done'), hex('text'), hex('muted')]).toEqual([octo.accent, octo.waiting, octo.done, octo.text, octo.textMuted]);
  });

  it('keeps commands, projects and messages off the Lock Screen', () => {
    const attributes = read('modules/octo-activity/ios/OctoActivityAttributes.swift');
    expect(attributes).not.toMatch(/name|project|task|message/i);
  });
});
