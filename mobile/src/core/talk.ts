import { alive, waiting } from './agents';
import type { Block, Step } from './chat';
import { running, spoken, stepTitle } from './chat';
import type { AgentView, Overview, SubagentView } from './protocol';
import type { ChatState } from './workspace';

export type HeadLine = {
  text: string;
  tone: 'accent' | 'waiting' | 'done' | 'lost' | 'muted';
};

export type LiveLine = {
  text: string;
  since: number | null;
};

const SECOND = 1000;

export function busy(agent: AgentView | null): boolean {
  return Boolean(agent && alive(agent) && (agent.starting || agent.state === 'working'));
}

export function headLine(agent: AgentView | null, now: number, terminal: boolean): HeadLine {
  if (!agent) return { text: 'Not here anymore', tone: 'muted' };
  if (terminal) return { text: 'Terminal', tone: 'muted' };
  if (agent.starting) return { text: 'Starting', tone: 'accent' };
  if (waiting(agent)) return { text: 'Needs you', tone: 'waiting' };
  if (agent.state === 'working') {
    const since = agent.turnStarted || agent.stateSince;
    return { text: since && now - since >= SECOND ? `Working, ${spoken(now - since)}` : 'Working', tone: 'accent' };
  }
  if (agent.state === 'done') return { text: 'Done', tone: 'done' };
  if (agent.state === 'lost') return { text: 'Was cut off', tone: 'lost' };
  return { text: agent.state === 'exited' ? 'Stopped' : 'Resting', tone: 'muted' };
}

export function isWorking(helper: SubagentView): boolean {
  return !helper.state || helper.state === 'working';
}

export function turnHelpers(agent: AgentView | null, list: SubagentView[]): SubagentView[] {
  if (!agent) return [];
  const since = busy(agent) || waiting(agent) ? agent.turnStarted : agent.stateSince !== null && agent.lastTurn !== null ? agent.stateSince - agent.lastTurn : null;
  return list.filter(helper => isWorking(helper) || (since !== null && helper.startedAt >= since - SECOND));
}

export function helperTitle(helper: SubagentView): string {
  return helper.description || helper.role || 'Helper';
}

export function helperLine(helper: SubagentView): string {
  if (isWorking(helper)) return helper.activity || 'Working';
  if (helper.state === 'stopped') return helper.result || 'Stopped before the end';
  return helper.result || 'Done';
}

export function helpersNote(list: SubagentView[]): string {
  const done = list.filter(helper => !isWorking(helper)).length;
  return done === list.length ? 'All done' : done ? `${done} done` : '';
}

export function liveLine(agent: AgentView, blocks: Block[], helpers: SubagentView[]): LiveLine {
  const step = running(blocks);
  const open = helpers.filter(isWorking);
  if (open.length && (!step || !agent.activity)) return { text: `Waiting for ${open.length} ${open.length === 1 ? 'helper' : 'helpers'}`, since: Math.min(...open.map(helper => helper.startedAt)) };
  if (agent.starting) return { text: 'Starting', since: agent.startedAt };
  const text = agent.activity || (step ? stepTitle(step) : '') || 'Thinking';
  return { text, since: step?.at || agent.turnStarted || agent.stateSince };
}

export function helperOf(step: Step, helpers: SubagentView[]): SubagentView | null {
  return helpers.find(helper => Boolean(helper.id && helper.call && helper.call === step.id)) || null;
}

export function queueLine(index: number, agent: AgentView): string {
  if (index > 0) return 'Goes after that';
  return waiting(agent) ? 'Goes after you answer' : 'Goes when it finishes';
}

export function changeCount(files: number): string {
  return `${files} ${files === 1 ? 'file' : 'files'} changed`;
}

export function linesInOut(insertions: number, deletions: number): string {
  return `${insertions} ${insertions === 1 ? 'line' : 'lines'} in, ${deletions} out`;
}

export function filesShort(agent: AgentView): string | null {
  const files = agent.changes?.files || 0;
  return files ? `${files} ${files === 1 ? 'file' : 'files'}` : null;
}

export function muted(overview: Overview | null, agent: number, now: number): boolean {
  return Boolean(overview?.mutes?.some(rule => rule.target.kind === 'agent' && rule.target.value === agent && (!rule.until || rule.until > now)));
}

export function totalsLine(files: number, insertions: number, deletions: number): string {
  return `${files} ${files === 1 ? 'file' : 'files'}, ${insertions} in, ${deletions} out`;
}

const SILENT_AFTER = 8000;

export function silent(agent: AgentView, chat: Pick<ChatState, 'heard' | 'session'> | null, now: number): boolean {
  if (!chat || !chat.heard || chat.session) return false;
  return !agent.startedAt || now - agent.startedAt >= SILENT_AFTER;
}

export function helperLive(helper: SubagentView, blocks: Block[]): LiveLine {
  const step = running(blocks);
  return { text: helper.activity || (step ? stepTitle(step) : '') || 'Thinking', since: step?.at || helper.startedAt };
}
