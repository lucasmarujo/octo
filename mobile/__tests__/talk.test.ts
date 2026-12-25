import type { Block } from '../src/core/chat';
import { entries, fold, prepend, spoken, stepsLine } from '../src/core/chat';
import { questionOf, simple } from '../src/core/asking';
import type { AgentView, AskView, ChatItem, SubagentView, UsageEntry } from '../src/core/protocol';
import { headLine, helperLine, helpersNote, liveLine, queueLine, silent, turnHelpers } from '../src/core/talk';
import { folderOf, lately, planLine, tidyPath } from '../src/core/task';

jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));

const NOW = 1_800_000_000_000;
const user = (text: string, at?: number): ChatItem => ({ kind: 'user', text, at }) as ChatItem;
const text = (value: string, at?: number): ChatItem => ({ kind: 'text', text: value, at }) as ChatItem;
const tool = (id: string, name: string, detail = id, at?: number): ChatItem => ({ kind: 'step', id, tool: name, detail, body: [], at });

function agent(state: AgentView['state'], extra: Partial<AgentView> = {}): AgentView {
  return { id: 1, session: 's', name: 'a', kind: 'claude', state, starting: false, activity: '', task: '', cwd: '/', project: 'p', color: '#fff', startedAt: 1, stateSince: NOW - 1000, turnStarted: NOW - 120_000, lastTurn: 60_000, branch: null, exit: null, ...extra };
}

function helper(extra: Partial<SubagentView> = {}): SubagentView {
  return { role: '', activity: '', description: 'Read the tests', startedAt: NOW - 5000, ...extra } as SubagentView;
}

describe('the conversation', () => {
  const turn = fold([], [user('Fix it', 1000), tool('1', 'Read'), text('I see.'), tool('2', 'Edit'), tool('3', 'Bash'), text('Fixed.', 121_000)]);

  it('folds a finished turn into one line and keeps the answer in sight', () => {
    const list = entries(turn, false);
    expect(list.map(entry => entry.type)).toEqual(['user', 'worked', 'text']);
    expect(list[1]).toMatchObject({ line: 'Worked for 2 min, 3 steps' });
  });

  it('shows every step of the turn still going', () => {
    expect(entries(turn, true).map(entry => entry.type)).toEqual(['user', 'steps', 'text', 'steps', 'text']);
  });

  it('counts the steps in words', () => {
    const steps = (turn.filter(block => block.type === 'steps') as Extract<Block, { type: 'steps' }>[]).flatMap(block => block.steps);
    expect(stepsLine(steps)).toBe('Read 1 file, edited 1, ran 1 command');
    expect([500, 45_000, 180_000, 3_900_000].map(spoken)).toEqual(['1s', '45s', '3 min', '1h 5']);
  });

  it('puts an earlier page before the first one, with keys that never move or repeat', () => {
    const grown = prepend(turn, [user('Before'), text('Older answer'), tool('0', 'Grep')]);
    const keys = grown.map(block => block.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.slice(-turn.length)).toEqual(turn.map(block => block.key));
    expect(prepend(turn, [])).toBe(turn);
  });

  it('joins the steps that a page cut in two', () => {
    const later = fold([], [tool('2', 'Edit'), text('Done')]);
    const grown = prepend(later, [user('Go'), tool('1', 'Read')]);
    expect(grown.map(block => block.type)).toEqual(['user', 'steps', 'text']);
    expect((grown[1] as Extract<Block, { type: 'steps' }>).steps.map(step => step.id)).toEqual(['1', '2']);
  });
});

describe('what an agent is doing', () => {
  it('is in the title', () => {
    expect(headLine(agent('working'), NOW, false)).toEqual({ text: 'Working, 2 min', tone: 'accent' });
    expect(headLine(agent('paused'), NOW, false)).toEqual({ text: 'Needs you', tone: 'waiting' });
    expect(headLine(agent('done'), NOW, true).text).toBe('Terminal');
    expect(headLine(null, NOW, false).text).toBe('Not here anymore');
  });

  it('waits for its helpers, or thinks', () => {
    expect(liveLine(agent('working'), [], [helper(), helper({ state: 'done' })])).toEqual({ text: 'Waiting for 1 helper', since: NOW - 5000 });
    expect(liveLine(agent('working'), [], []).text).toBe('Thinking');
  });

  it('counts only the helpers of this turn', () => {
    const old = helper({ state: 'done', startedAt: NOW - 900_000 });
    expect(turnHelpers(agent('working'), [old, helper({ state: 'done' })])).toHaveLength(1);
    expect(helpersNote([helper({ state: 'done' }), helper()])).toBe('1 done');
    expect(helpersNote([helper({ state: 'done' })])).toBe('All done');
    expect(helperLine(helper({ state: 'stopped' }))).toBe('Stopped before the end');
  });

  it('goes to the terminal when there is no conversation to read', () => {
    const none = { heard: true, session: null };
    expect(silent(agent('working', { startedAt: NOW - 9000 }), none, NOW)).toBe(true);
    expect(silent(agent('working', { startedAt: NOW - 1000 }), none, NOW)).toBe(false);
    expect(silent(agent('working'), { heard: true, session: 's' }, NOW)).toBe(false);
  });

  it('says when a queued message goes', () => {
    expect(queueLine(0, agent('working'))).toBe('Goes when it finishes');
    expect(queueLine(0, agent('paused'))).toBe('Goes after you answer');
    expect(queueLine(1, agent('working'))).toBe('Goes after that');
  });
});

describe('a question of an agent', () => {
  const ask = (extra: Partial<AskView>): AskView => ({ id: 'q', question: '', context: [], options: [{ key: '1', label: 'Yes', role: 'allow' }, { key: '3', label: 'No', role: 'deny' }], insertions: 0, deletions: 0, ...extra }) as AskView;

  it('is said in plain words, with a yes and a no when that is all it takes', () => {
    const edit = questionOf(ask({ tool: 'Edit', detail: 'src/app.css', insertions: 12, deletions: 3 }));
    expect(edit).toMatchObject({ title: 'Edit app.css?', text: 'It adds 12 lines and removes 3.' });
    expect(simple(edit)).toBe(true);
    expect(questionOf(ask({ tool: 'Bash', detail: 'npm test' }))).toMatchObject({ title: 'Run this command?', body: ['npm test'] });
  });

  it('shows every choice when they are not a yes and a no', () => {
    const open = questionOf(ask({ question: 'Which one?', options: [{ key: '1', label: 'Blue', role: 'other' }, { key: '2', label: 'Red', role: 'other' }] as AskView['options'] }));
    expect(simple(open)).toBe(false);
    expect(open.options).toHaveLength(2);
  });
});

describe('a new task', () => {
  it('names a folder the short way on every system', () => {
    expect(tidyPath('C:\\Users\\ana\\dev\\web')).toBe('~/dev/web');
    expect(tidyPath('/home/ana')).toBe('~');
    expect(folderOf('/Users/ana/dev/web')).toEqual({ name: 'web', path: '/Users/ana/dev/web', inside: '~/dev' });
  });

  it('offers the folders used lately, the current one first and none twice', () => {
    const at = (cwd: string, startedAt: number) => agent('idle', { cwd, startedAt });
    expect(lately([at('/a', 1), at('/b', 9), at('/c', 5), at('/a', 2)], '/c').map(folder => folder.path)).toEqual(['/c', '/b', '/a']);
  });

  it('says how much of the plan is left before the task starts', () => {
    const usage = [{ kind: 'claude', windows: [{ label: '5h', used: 40, resetsAt: null }], credits: null, problem: null }, { kind: 'codex', windows: [{ label: '5h', used: 97, resetsAt: NOW + 2_220_000 }], credits: null, problem: null }] as UsageEntry[];
    expect(planLine('claude', usage, NOW)).toEqual({ text: '60% left', low: false });
    expect(planLine('codex', usage, NOW)).toEqual({ text: 'Almost out, back in 37m', low: true });
    expect(planLine('pi', usage, NOW)).toEqual({ text: 'No limit', low: false });
    expect(planLine('grok', usage, NOW)).toBeNull();
  });
});
