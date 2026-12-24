import { doing, idleRunning, label, title, removeAllAsk, removeAsk, still, stopAllAsk, stopAsk } from '../src/core/agents';
import model from '../src/core/model';
import type { AgentView, Run } from '../src/core/protocol';
import { budgeted } from '../src/screens/agent/Changes';
import { shiftFor } from '../src/screens/agent/Terminal';
import { scanWindow } from '../src/screens/start/Scan';
import { kindColor } from '../src/theme/kinds';
import { THEMES } from '../src/theme/tokens';
import { ANDROID_STAND_INS, termText } from '../src/theme/type';
import { providerXml } from '../src/ui/ProviderMark';

jest.mock('../modules/octo-scanner', () => ({ __esModule: true, default: { requestAccess: jest.fn() }, ScannerView: () => null }));
jest.mock('../modules/octo-link', () => ({ __esModule: true, default: { open: jest.fn(), send: jest.fn(), close: jest.fn(), addListener: jest.fn() } }));
jest.mock('../src/core/storage', () => ({ load: jest.fn(async () => null), save: jest.fn(async () => {}) }));

function agent(state: AgentView['state']): AgentView {
  return { id: 1, session: 's', name: 'a', kind: 'claude', state, starting: false, activity: '', task: '', cwd: '/', project: 'p', color: '#fff', startedAt: 1, stateSince: 1, turnStarted: 1, lastTurn: null, branch: null, exit: null };
}

describe('the provider of an agent', () => {
  const desktop = jest.requireActual<{ PROVIDER_ICONS: Record<string, string> }>('../../desktop/ui/js/icons.js').PROVIDER_ICONS;

  it('is drawn with the very logo the desktop shows', () => {
    for (const kind of ['claude', 'codex', 'kilo', 'opencode', 'antigravity', 'grok', 'qwen', 'kimi'] as const) {
      expect(providerXml(kind)).toBe(desktop[kind]);
      expect(providerXml(kind)).toContain('viewBox="0 0 24 24"');
    }
  });

  it('keeps the mark of the agents without a logo and of the terminal', () => {
    expect(providerXml('pi')).toBeNull();
    expect(providerXml('terminal')).toBeNull();
    expect(providerXml('toString')).toBeNull();
    expect(model.kindMark('pi')).toBe('π');
    expect(providerXml('kiro')).toBeNull();
    expect(model.kindMark('kiro')).toBe('K');
  });
});

describe('what an agent is doing', () => {
  it('puts the warning of its launch before its activity', () => {
    const plain = { ...agent('working'), activity: 'Reading', notes: [] as string[] };
    expect(doing(plain)).toEqual({ text: 'Reading', tone: 'text' });
    const warned = { ...plain, notes: ['connectors: github: the login expired'] };
    expect(doing(warned)).toEqual({ text: 'connectors: github: the login expired · Reading', tone: 'yellow' });
  });
});

describe('stopping and removing agents', () => {
  const one = (id: number, state: AgentView['state'], extra: Partial<AgentView> = {}): AgentView => ({ ...agent(state), id, name: `agent-${id}`, ...extra });

  it('asks before ending a running agent and before deleting a stopped one, saying what is lost', () => {
    expect(stopAsk(one(1, 'working', { activity: 'Editing app.css' }))).toEqual({ title: 'Stop agent-1?', text: 'It is in the middle of something: Editing app.css. What it already wrote stays.', action: 'Stop' });
    expect(removeAsk(one(2, 'exited'))).toEqual({ title: 'Remove agent-2?', text: 'The agent and its conversation are deleted.', action: 'Remove' });
    expect(removeAsk(one(3, 'lost', { branch: 'octo/fix-login' })).text).toBe('The agent and its conversation are deleted. Its copy of the project and the octo/fix-login branch go too.');
  });

  it('stops the idle agents still running and removes the stopped ones, never the working or the interrupted', () => {
    const list = [one(1, 'idle'), one(2, 'exited'), one(3, 'lost'), one(4, 'working'), one(5, 'done'), one(6, 'idle', { starting: true }), one(7, 'idle', { branch: 'octo/b' })];
    expect(idleRunning(list).map(entry => entry.id)).toEqual([1, 7]);
    expect(stopAllAsk(idleRunning(list))).toEqual({ title: 'Stop 2 idle agents?', text: 'What they already wrote stays.', action: 'Stop all' });
    expect(removeAllAsk([list[1]])).toEqual({ title: 'Remove 1 stopped agent?', text: 'The agents and their conversations are deleted.', action: 'Remove all' });
    expect(removeAllAsk([one(8, 'exited', { branch: 'octo/c' })]).text).toBe('The agents and their conversations are deleted. Their copies of the project and their branches go too.');
  });

  it('leaves out of a confirmed batch the agents that changed while the question was open', () => {
    const asked = [one(1, 'idle'), one(7, 'idle')];
    const now = [one(1, 'working'), one(7, 'idle'), one(9, 'idle')];
    expect(still(asked, idleRunning(now)).map(entry => entry.id)).toEqual([7]);
  });
});

describe('the changes of an agent', () => {
  it('stop at the line budget so a huge diff never freezes the phone', () => {
    const lines = (count: number) => Array.from({ length: count }, (_, number) => ({ kind: 'add' as const, number, text: 'x' }));
    const files = [
      { name: 'a', insertions: 3, deletions: 0, hunks: [{ title: '', lines: lines(3) }] },
      { name: 'b', insertions: 5, deletions: 0, hunks: [{ title: '', lines: lines(5) }] },
      { name: 'c', insertions: 1, deletions: 0, hunks: [{ title: '', lines: lines(1) }] },
    ];
    const shown = budgeted(files, 6);
    expect(shown.files.map(file => [file.name, file.hunks[0].lines.length])).toEqual([
      ['a', 3],
      ['b', 3],
    ]);
    expect(shown.cut).toBe(true);
    expect(budgeted(files, 100).cut).toBe(false);
  });
});

describe('the terminal on Android', () => {
  it('draws the symbols of Claude that no Android font carries with ones it does, cell for cell', () => {
    const footer = '  ⏵⏵ accept edits on (shift+tab to cycle)';
    expect(termText(footer, ANDROID_STAND_INS)).toBe('  ▸▸ accept edits on (shift+tab to cycle)');
    expect(termText('⏺ Read(app.js)', ANDROID_STAND_INS)).toBe('● Read(app.js)');
    expect(termText('⏸ plan mode on', ANDROID_STAND_INS)).toBe('‖ plan mode on');
    expect(termText(footer, ANDROID_STAND_INS)).toHaveLength(footer.length);
  });

  it('leaves the text alone where the fonts carry them', () => {
    const line = '  ⎿  Read 412 lines ⏵⏵ ✻ ● ⠋';
    expect(termText(line, null)).toBe(line);
    expect(termText('  ⎿  Read 412 lines ✻ ⠋', ANDROID_STAND_INS)).toBe('  ⎿  Read 412 lines ✻ ⠋');
  });
});

describe('the terminal of an agent with the keyboard open', () => {
  const LINE = 14.4;
  const HEIGHT = 300;
  const blank: Run[] = [['', -1, -1, 0]];
  const text = (value: string): Run[] => [[value, -1, -1, 0]];
  const screen = (rows: Run[][], cursor: [number, number] | null, scroll = 0) => ({ rows, cols: 40, cursor, scroll });

  it('keeps a shell that printed little in sight from the top', () => {
    const rows = [text('Microsoft Windows'), blank, text('C:\\work>'), ...Array<Run[]>(37).fill(blank)];
    expect(shiftFor(screen(rows, [2, 8]), LINE, HEIGHT)).toBe(0);
  });

  it('follows an agent that filled its screen down to the last line', () => {
    const rows = Array.from({ length: 40 }, (_, index) => text(`line ${index}`));
    expect(shiftFor(screen(rows, null), LINE, HEIGHT)).toBe(Math.round(6 + 40 * LINE - HEIGHT));
  });

  it('keeps the cursor in sight below the last printed line, unless the phone reads the history', () => {
    const rows = [text('a'), ...Array<Run[]>(39).fill(blank)];
    expect(shiftFor(screen(rows, [30, 0]), LINE, HEIGHT)).toBe(Math.round(6 + 31 * LINE - HEIGHT));
    expect(shiftFor(screen(rows, [30, 0], 5), LINE, HEIGHT)).toBe(0);
  });

  it('counts a colored bar without words as printed', () => {
    const bar: Run[] = [['   ', -1, 4, 0]];
    const rows = [...Array<Run[]>(35).fill(blank), bar, ...Array<Run[]>(4).fill(blank)];
    expect(shiftFor(screen(rows, null), LINE, HEIGHT)).toBe(Math.round(6 + 36 * LINE - HEIGHT));
  });
});

describe('the camera window', () => {
  it('stays square, centered and above the words at the bottom', () => {
    expect(scanWindow(390, 844)).toEqual({ left: 60, top: 0.36 * (844 - 270), side: 270 });
    expect(scanWindow(320, 400)).toEqual({ left: 60, top: 72, side: 200 });
  });
});

describe('an agent kind this build does not know', () => {
  it('is shown with its own name, the generic color and the first letter as mark', () => {
    const unknown = 'newcli' as AgentView['kind'];
    expect(label(unknown)).toBe('newcli');
    expect(title(unknown)).toBe('newcli');
    expect(kindColor(THEMES.octo, unknown)).toBe(THEMES.octo.kind.other);
    expect(providerXml(unknown)).toBeNull();
    expect(model.kindMark(unknown)).toBe('N');
  });
});
