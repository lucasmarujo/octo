import type { Asked } from './model';
import type { AgentView, AskRole, AskView } from './protocol';

export type AskOption = {
  key: string;
  label: string;
  detail: string;
  role: AskRole;
};

export type Question = {
  id: string;
  title: string;
  text: string;
  body: string[];
  options: AskOption[];
  allow: AskOption | null;
  always: AskOption | null;
  deny: AskOption | null;
  writes: boolean;
  short: string;
};

export type Reply = {
  option?: string;
  text?: string;
};

const DENIALS = ['no', 'reject', 'deny', 'cancel', 'decline'];
const APPROVALS = ['yes', 'allow', 'approve', 'proceed', 'accept'];
const LASTING = ["don't ask again", 'don’t ask again', 'always', 'for this session', 'during this session'];
const WRITING = ['type something', 'type your'];
const EDITS = ['Edit', 'MultiEdit', 'NotebookEdit', 'apply_patch'];
const RUNS = ['Bash', 'PowerShell', 'shell', 'local_shell', 'exec_command'];
const WRITES = ['Write'];
const READS = ['Read'];
const FETCHES = ['WebFetch', 'WebSearch'];
const QUESTION_TOOL = 'AskUserQuestion';
const PATH_SEPARATOR = /[\\/]/;
const SHORT_CHARS = 60;
const FALLBACK = 'Waiting for your answer';

function fileOf(detail: string): string {
  return detail.split(PATH_SEPARATOR).pop() || detail;
}

function cut(text: string): string {
  const line = text.split('\n')[0];
  return line.length > SHORT_CHARS ? `${line.slice(0, SHORT_CHARS - 1)}…` : line;
}

export function roleOf(label: string): AskRole {
  const lower = label.toLowerCase();
  const first = lower.split(/[^\p{L}\p{N}]/u)[0];
  if (WRITING.some(mark => lower.startsWith(mark))) return 'write';
  if (DENIALS.includes(first)) return 'deny';
  if (LASTING.some(mark => lower.includes(mark))) return 'always';
  if (APPROVALS.includes(first)) return 'allow';
  return 'other';
}

function lines(count: number): string {
  return `${count} ${count === 1 ? 'line' : 'lines'}`;
}

export function changeLine(added: number, removed: number): string {
  if (added && removed) return `It adds ${lines(added)} and removes ${removed}.`;
  if (added) return `It adds ${lines(added)}.`;
  return removed ? `It removes ${lines(removed)}.` : '';
}

function about(ask: AskView): Pick<Question, 'title' | 'text' | 'body' | 'short'> {
  const tool = ask.tool || '';
  const detail = ask.detail || '';
  const body = ask.body || [];
  const file = fileOf(detail);
  if (tool === QUESTION_TOOL || !tool) return { title: ask.question || FALLBACK, text: '', body: ask.context, short: cut(ask.question) || FALLBACK };
  if (EDITS.includes(tool) && file) return { title: `Edit ${file}?`, text: changeLine(ask.insertions, ask.deletions), body, short: `Wants to edit ${file}` };
  if (WRITES.includes(tool) && file) return { title: `Write ${file}?`, text: changeLine(ask.insertions, ask.deletions), body, short: `Wants to write ${file}` };
  if (READS.includes(tool) && file) return { title: `Read ${file}?`, text: '', body, short: `Wants to read ${file}` };
  if (RUNS.includes(tool)) return { title: 'Run this command?', text: '', body: body.length ? body : [detail].filter(Boolean), short: detail ? `Wants to run ${cut(detail)}` : 'Wants to run a command' };
  if (FETCHES.includes(tool)) return { title: 'Open this page?', text: '', body: [detail].filter(Boolean), short: `Wants to open ${cut(detail)}` };
  return { title: ask.question || `Use ${tool}?`, text: '', body: body.length ? body : [detail].filter(Boolean), short: `Wants to use ${tool}` };
}

function build(id: string, words: Pick<Question, 'title' | 'text' | 'body' | 'short'>, options: AskOption[]): Question {
  const only = (role: AskRole) => {
    const found = options.filter(option => option.role === role);
    return found.length === 1 ? found[0] : null;
  };
  const known = options.every(option => option.role === 'allow' || option.role === 'always' || option.role === 'deny');
  return {
    id,
    ...words,
    options: options.filter(option => option.role !== 'write'),
    allow: known ? only('allow') : null,
    always: known ? only('always') : null,
    deny: known ? only('deny') : null,
    writes: options.some(option => option.role === 'write' || option.role === 'deny'),
  };
}

export function questionOf(ask: AskView): Question {
  return build(
    ask.id,
    about(ask),
    ask.options.map(option => ({ key: option.key, label: option.label, detail: option.description || '', role: option.role })),
  );
}

export function questionFrom(asked: Asked): Question {
  const words = { title: asked.question || FALLBACK, text: '', body: asked.context, short: cut(asked.question) || FALLBACK };
  return build(
    JSON.stringify(asked),
    words,
    asked.options.map(option => ({ key: option.key, label: option.label, detail: '', role: option.danger ? 'deny' : roleOf(option.label) })),
  );
}

export function simple(question: Question | null | undefined): boolean {
  return Boolean(question && question.allow && question.deny);
}

export function wants(question: Question | null | undefined, agent: AgentView): string {
  if (question) return question.short;
  return agent.activity || FALLBACK;
}
