import { alive, waiting } from './agents';
import type { FlowAsk } from './flows';
import { askKey } from './flows';
import type { LinkPhase } from './link';
import model from './model';
import { needsYou } from './octo';
import type { AgentView, BotView, OrchestratorView, Overview, UsageEntry } from './protocol';
import { load, save } from './storage';
import { Store } from './store';

export type Need = { type: 'agent'; key: string; agent: AgentView } | { type: 'flow'; key: string; ask: FlowAsk } | { type: 'octo'; key: string; count: number } | { type: 'bot'; key: string; bot: BotView };

export type Homed = {
  needs: Need[];
  cut: AgentView[];
  working: AgentView[];
  ready: AgentView[];
  resting: AgentView[];
};

export type Plan = {
  kind: string;
  text: string;
  share: number | null;
  low: boolean;
};

export type Calm = {
  title: string;
  text: string | null;
};

export type Row =
  | { type: 'section'; key: string; title: string; note: string; all: boolean }
  | { type: 'agent'; key: string; agent: AgentView; last: boolean; rests: boolean };

const LEFT = 'left';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const RESTING_SHOWN = 2;
export const NEEDS_OPEN = 3;
const LOW_CREDITS = 1;

export const left = new Store<string[]>([]);

export function lostKey(device: string, agent: AgentView): string {
  return `${device}:${agent.id}:${agent.startedAt || 0}`;
}

export async function loadLeft(): Promise<void> {
  const saved = await load<unknown>(LEFT);
  left.set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []);
}

export function leave(device: string, agents: AgentView[], known: AgentView[]): void {
  const lost = known.filter(agent => agent.state === 'lost').map(agent => lostKey(device, agent));
  const others = left.get().filter(key => !key.startsWith(`${device}:`) || lost.includes(key));
  const next = [...new Set([...others, ...agents.map(agent => lostKey(device, agent))])];
  left.set(next);
  save(LEFT, next).catch(() => {});
}

function newest(first: AgentView, second: AgentView): number {
  return (second.stateSince || second.startedAt || 0) - (first.stateSince || first.startedAt || 0);
}

function oldest(first: AgentView, second: AgentView): number {
  return (first.stateSince || first.startedAt || 0) - (second.stateSince || second.startedAt || 0);
}

export type HomeInput = {
  device: string;
  agents: AgentView[];
  answered: ReadonlyMap<number, number>;
  left: string[];
  octo: OrchestratorView | null;
  bots: BotView[] | null;
  flows: FlowAsk[];
  whole: boolean;
};

export function sorted({ device, agents, answered, left: gone, octo, bots, flows, whole }: HomeInput): Homed {
  const asks = octo && octo.online && octo.enabled ? needsYou(octo) : [];
  const shown = new Set(agents.map(agent => agent.id));
  const inOcto = new Set(asks.map(ask => ask.agent));
  const waitingBots = (bots || []).filter(bot => bot.waiting !== null && bot.waiting !== undefined && (whole || shown.has(bot.waiting)));
  const inBots = new Set(waitingBots.map(bot => bot.waiting));
  const homed: Homed = { needs: [], cut: [], working: [], ready: [], resting: [] };
  const answering: AgentView[] = [];
  const asking: AgentView[] = [];
  for (const agent of agents) {
    if (agent.state === 'lost') (agent.left || gone.includes(lostKey(device, agent)) ? homed.resting : homed.cut).push(agent);
    else if (waiting(agent)) {
      if (answered.get(agent.id) === (agent.stateSince || 0)) answering.push(agent);
      else if (!inBots.has(agent.id) && !inOcto.has(agent.id)) asking.push(agent);
    } else if (model.column(agent) === 'working') homed.working.push(agent);
    else if (agent.state === 'done') homed.ready.push(agent);
    else homed.resting.push(agent);
  }
  homed.working = [...homed.working, ...answering].sort(newest);
  homed.ready.sort(newest);
  homed.resting.sort(newest);
  homed.needs = asking.sort(oldest).map(agent => ({ type: 'agent', key: `a${agent.id}`, agent }));
  const count = whole ? asks.length : asks.filter(ask => shown.has(ask.agent)).length;
  if (count) homed.needs.push({ type: 'octo', key: 'octo', count });
  for (const bot of waitingBots) homed.needs.push({ type: 'bot', key: `b${bot.id}`, bot });
  if (whole) for (const ask of flows) homed.needs.push({ type: 'flow', key: askKey(ask), ask });
  return homed;
}

export function rowsOf(homed: Homed): Row[] {
  const rows: Row[] = [];
  const add = (key: string, title: string, list: AgentView[], shown: number, rests: boolean) => {
    if (!list.length) return;
    const more = list.length > shown;
    rows.push({ type: 'section', key, title, note: more ? `See all ${list.length}` : String(list.length), all: rests });
    list.slice(0, shown).forEach((agent, index, part) => rows.push({ type: 'agent', key: `r${agent.id}`, agent, last: index === part.length - 1, rests }));
  };
  add('working', 'Working', homed.working, homed.working.length, false);
  add('ready', 'Ready for you', homed.ready, homed.ready.length, false);
  add('resting', 'Resting', homed.resting, RESTING_SHOWN, true);
  return rows;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function calmOf(phase: LinkPhase, homed: Homed, overview: Overview | null, late: boolean): Calm {
  if (phase === 'offline' || (phase === 'connecting' && late)) return { title: 'Computer is away', text: 'Turn it on or open Octo there. This phone connects again by itself.' };
  if (!overview) return { title: 'One moment', text: 'Asking your computer what is going on.' };
  const cut = homed.cut.length;
  if (cut) return { title: `${cut} ${cut === 1 ? 'was' : 'were'} cut off`, text: `The computer restarted while ${cut === 1 ? 'it' : 'they'} worked.` };
  const needs = homed.needs.length;
  if (needs) return { title: `${needs} ${needs === 1 ? 'needs' : 'need'} you`, text: null };
  const working = homed.working.length;
  if (working) return { title: 'All going well', text: `${working} ${working === 1 ? 'is' : 'are'} working. Nothing needs you.` };
  const ready = homed.ready.length;
  return ready ? { title: 'All done', text: `${plural(ready, 'agent', 'agents')} finished. Nothing needs you.` } : { title: 'All quiet', text: 'No one is working right now.' };
}

export function credit(dollars: number): string {
  return `$${dollars.toFixed(2)}`;
}

export function plansOf(usage: UsageEntry[] | null): Plan[] {
  const plans: Plan[] = [];
  for (const entry of usage || []) {
    if (entry.windows.length) {
      const used = Math.max(...entry.windows.map(window => window.used));
      const share = Math.min(1, Math.max(0, 1 - used / 100));
      plans.push({ kind: entry.kind, text: `${Math.round(share * 100)}%`, share, low: used >= model.USAGE_ALERT });
    } else if (entry.credits !== null) plans.push({ kind: entry.kind, text: credit(entry.credits), share: null, low: entry.credits < LOW_CREDITS });
  }
  return plans;
}

export function windowName(label: string): string {
  if (/^(5h|session)$/i.test(label)) return 'Now';
  if (/^(7d|week|weekly)$/i.test(label)) return 'This week';
  if (/^(30d|month|monthly)$/i.test(label)) return 'This month';
  return label;
}

const TIGHT_HOURS = /h(?=\d)/;

function lasting(ms: number): string {
  return model.duration(ms).replace(TIGHT_HOURS, 'h ');
}

export function fillText(resetsAt: number | null, now: number): string {
  if (!resetsAt) return '';
  return resetsAt > now ? `Fills up again in ${lasting(resetsAt - now)}` : 'Fills up again now';
}

export function planLabel(plan: Plan, name: string): string {
  return `${name}, ${plan.text} left${plan.low ? ', almost out' : ''}`;
}

export function age(since: number | null, now: number): string {
  return since === null ? '' : lasting(now - since);
}

export function ago(ms: number): string {
  if (ms < MINUTE) return 'just now';
  if (ms < 60 * MINUTE) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) return `${Math.floor(ms / (60 * MINUTE))}h ago`;
  return ms < 2 * DAY ? 'yesterday' : `${Math.floor(ms / DAY)} days ago`;
}

function testsLine(agent: AgentView): string {
  if (agent.test === 'passed') return ', tests pass';
  if (agent.test === 'failed') return ', tests fail';
  return agent.test === 'running' ? ', testing' : '';
}

export function filesLine(agent: AgentView): string {
  return agent.changes && agent.changes.files ? `${plural(agent.changes.files, 'file', 'files')} changed` : '';
}

const DOING = /^\p{L}+ing\b/u;

function lower(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

function was(doing: string): string {
  return DOING.test(doing) ? `Was ${lower(doing)}` : 'Was working';
}

export function lineOf(agent: AgentView, now: number, away = false): string {
  const doing = agent.activity || agent.task || '';
  if (agent.state === 'lost') return doing ? was(doing) : 'Cut off';
  if (away && agent.state === 'paused') return 'Was waiting for you';
  if (away && agent.state === 'working') return was(doing);
  if (agent.starting) return 'Starting';
  if (agent.state === 'paused') return 'Going on with your answer';
  if (agent.kind === 'terminal' && alive(agent)) return agent.activity || (agent.state === 'working' ? 'Running a command' : 'Open terminal');
  const helpers = (agent.subagents || []).length;
  if (agent.state === 'working') return doing || (helpers ? `Waiting for ${plural(helpers, 'helper', 'helpers')}` : 'Working');
  if (agent.state === 'done') {
    const files = filesLine(agent);
    return `Done${files ? `, ${files}` : ''}${testsLine(agent)}`;
  }
  if (agent.state === 'exited') return agent.stateSince ? `Stopped ${ago(now - agent.stateSince)}` : 'Stopped';
  return agent.task || 'Waiting for a task';
}

export function timeOf(agent: AgentView, now: number): string {
  if (agent.starting) return '';
  if (agent.state === 'working' && agent.kind !== 'terminal') return age(agent.turnStarted || agent.stateSince, now);
  return age(agent.stateSince || agent.startedAt, now);
}

export function awayFor(seenAt: number | undefined, now: number): string {
  if (!seenAt || now - seenAt < 2 * MINUTE) return 'Away';
  const gone = now - seenAt;
  if (gone < 60 * MINUTE) return `Away for ${plural(Math.floor(gone / MINUTE), 'minute', 'minutes')}`;
  return gone < DAY ? `Away for ${plural(Math.floor(gone / (60 * MINUTE)), 'hour', 'hours')}` : `Away for ${plural(Math.floor(gone / DAY), 'day', 'days')}`;
}

export function connectionLine(phase: LinkPhase, seenAt: number | undefined, now: number): { text: string; on: boolean } {
  if (phase === 'live') return { text: 'On', on: true };
  if (phase === 'connecting') return { text: 'Connecting', on: false };
  if (phase === 'offline') return { text: awayFor(seenAt, now), on: false };
  return { text: deviceLine(phase, null).text, on: false };
}

export function removable(agents: AgentView[]): AgentView[] {
  return agents.filter(agent => agent.state === 'exited' || agent.state === 'lost');
}

export function deviceLine(phase: LinkPhase, overview: Overview | null, shown?: number): { text: string; waiting: boolean } {
  if (phase === 'unpaired') return { text: 'Forgot this phone', waiting: false };
  if (phase === 'outdated') return { text: 'Needs an update', waiting: false };
  if (phase === 'replaced') return { text: 'Open on another phone', waiting: false };
  if (phase === 'offline') return { text: 'Away', waiting: false };
  if (!overview) return { text: 'Connecting', waiting: false };
  const needs = shown ?? overview.agents.filter(waiting).length;
  if (needs) return { text: `${needs} ${needs === 1 ? 'needs' : 'need'} you`, waiting: true };
  const working = overview.agents.filter(agent => model.column(agent) === 'working').length;
  return { text: working ? `${working} working` : 'All calm', waiting: false };
}
