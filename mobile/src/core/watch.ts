import * as Notifications from 'expo-notifications';
import { Alert, AppState } from 'react-native';

import type { WatchModule } from '../../modules/octo-watch';
import { alive, title } from './agents';
import type { Device } from './devices';
import { devices } from './devices';
import type { DeviceLink, LinkPhase } from './link';
import type { Links } from './links';
import { openDevice } from './nav';
import { answerMessage, chatMessage, readView } from './octo';
import type { AgentKind, AgentView, AlertKind, BotView, BridgeMsg, ChatItem, Decision, MuteRule, OrchestratorView, Overview, PhoneMsg, SpendReport, UsageEntry } from './protocol';
import { nameColor, readBots, runLine } from './bots';
import { readSpend } from './spend';
import { load, save } from './storage';

export type WatchPhase = 'live' | 'connecting' | 'offline';
export type WatchAgentState = 'needs' | 'working' | 'done' | 'idle' | 'lost';
export type WatchBotState = 'needs' | 'running' | 'paused' | 'idle';
export type WatchRequestKind = 'decision' | 'agent' | 'bot';
export type WatchRunResult = 'passed' | 'done' | 'failed' | 'skipped' | 'running';

export type WatchDevice = { id: string; name: string; phase: WatchPhase };

export type WatchAgent = {
  id: number;
  name: string;
  kind: AgentKind;
  state: WatchAgentState;
  project: string;
  doing: string;
  session: string;
  since: number | null;
  talks: boolean;
};

export type WatchRequest = {
  key: string;
  kind: WatchRequestKind;
  decision: number | null;
  agent: number | null;
  bot: number | null;
  name: string;
  agentKind: string;
  project: string;
  question: string;
  detail: string;
  since: number;
  onWatch: boolean;
  note: string;
};

export type WatchRun = { result: WatchRunResult; text: string; duration: number | null; at: number };

export type WatchBot = {
  id: number;
  name: string;
  color: string;
  state: WatchBotState;
  project: string;
  next: number | null;
  last: WatchRun | null;
};

export type WatchUsage = { kind: AgentKind; name: string; window: string; used: number; resetsAt: number | null };
export type WatchSpend = { total: number; from: string; to: string; days: number[] };
export type WatchOcto = { online: boolean; enabled: boolean; thinking: boolean; said: string | null };

export type WatchCounts = { agents: number; working: number; needs: number; bots: number };

export type WatchSnapshot = {
  v: number;
  at: number;
  linked: boolean;
  device: string | null;
  devices: WatchDevice[];
  agents: WatchAgent[];
  requests: WatchRequest[];
  bots: WatchBot[];
  usage: WatchUsage[];
  spend: WatchSpend | null;
  octo: WatchOcto | null;
  focusUntil: number | null;
  focused: boolean;
  quiet: AlertKind[];
  counts: WatchCounts;
};

export type WatchAsk =
  | { type: 'link' }
  | { type: 'refresh' }
  | { type: 'select'; device: string }
  | { type: 'answer'; id: string; device: string; decision: number; allow: boolean }
  | { type: 'runBot'; id: string; device: string; bot: number }
  | { type: 'say'; id: string; device: string; agent: number; session: string; text: string }
  | { type: 'tellOcto'; id: string; device: string; text: string }
  | { type: 'conversation'; device: string; agent: number }
  | { type: 'open'; device: string; agent: number | null }
  | { type: 'focus'; id: string; device: string; until: number | null }
  | { type: 'quiet'; id: string; device: string; kind: AlertKind; quiet: boolean };

export type WatchNews =
  | { type: 'done'; id: string; ok: boolean; problem: string | null }
  | { type: 'conversation'; device: string; agent: number; text: string | null };

export type Planned =
  | { kind: 'send'; id: string; device: string; messages: PhoneMsg[] }
  | { kind: 'fail'; id: string; problem: string }
  | { kind: 'repeat'; id: string }
  | { kind: 'ask'; device: string; message: PhoneMsg; agent: number }
  | { kind: 'link' }
  | { kind: 'refresh' }
  | { kind: 'select'; device: string }
  | { kind: 'open'; device: string; agent: number | null }
  | { kind: 'ignore' };

export type DeviceState = {
  device: Device;
  phase: LinkPhase;
  overview: Overview | null;
  usage: UsageEntry[] | null;
  octo: OrchestratorView | null;
  bots: BotView[] | null;
  spend: SpendReport | null;
};

export type SnapshotInput = {
  linked: boolean;
  selected: string | null;
  states: DeviceState[];
};

export type PlanContext = {
  linked: boolean;
  states: DeviceState[];
  sent: ReadonlySet<string>;
  now: number;
};

export const WATCH_VERSION = 1;
export const MAX_AGENTS = 24;
export const MAX_BOTS = 12;
export const MAX_REQUESTS = 12;
export const MAX_USAGE = 6;
export const MAX_NAME = 40;
export const MAX_LINE = 80;
export const MAX_QUESTION = 90;
export const MAX_DETAIL = 80;
export const MAX_SAID = 280;
export const MAX_SAY = 2000;
export const MAX_ID = 64;
export const SENT_KEPT = 64;
export const FRESH_MS = 15 * 60 * 1000;
export const PUBLISH_MS = 2000;
export const SPEND_DAYS = 7;
export const CONVERSATION_MS = 8000;
const DENY_KEY = 'Escape';
const CHANGE_TOOLS = ['Edit', 'MultiEdit', 'NotebookEdit', 'Write'];
const ALERT_KINDS: AlertKind[] = ['requests', 'finished', 'failures'];
const PHONE: MuteRule['target'] = { kind: 'channel', value: 'phone' };
const STORE_NAME = 'watch';
const ELLIPSIS = '…';

export const NOTES = {
  change: 'Check the diff before publishing.',
  long: 'Read the whole request on your phone.',
  stale: 'This request is old. Review it on your phone.',
  open: 'Answer it on your phone.',
  bot: 'Check its work before it continues.',
};

export const PROBLEMS = {
  unlinked: 'Link this watch in Octo on your phone first.',
  offline: 'No connection to this computer.',
  unknown: 'This computer is no longer paired.',
  gone: 'This request is no longer waiting.',
  phoneOnly: 'Review this one on your phone.',
  noBot: 'This bot no longer exists.',
  running: 'This bot is already running.',
  ended: 'That session ended. Pick the agent again.',
  empty: 'Say something first.',
  long: 'That message is too long for the watch.',
  octo: 'Octo is not ready for a message.',
  past: 'That time has already passed.',
};

function cut(text: string | null | undefined, max: number): string {
  const line = (text || '').replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}${ELLIPSIS}` : line;
}

function watchPhase(phase: LinkPhase): WatchPhase {
  if (phase === 'live') return 'live';
  return phase === 'connecting' ? 'connecting' : 'offline';
}

function folderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function agentState(agent: AgentView): WatchAgentState {
  if (agent.state === 'paused' && !agent.starting) return 'needs';
  if (agent.starting || agent.state === 'working') return 'working';
  if (agent.state === 'lost' || agent.state === 'exited') return 'lost';
  return agent.state === 'done' ? 'done' : 'idle';
}

const AGENT_ORDER: WatchAgentState[] = ['needs', 'working', 'done', 'idle', 'lost'];

export function agentsOf(overview: Overview | null): WatchAgent[] {
  if (!overview) return [];
  return overview.agents
    .map(agent => ({ agent, state: agentState(agent) }))
    .sort((first, second) => AGENT_ORDER.indexOf(first.state) - AGENT_ORDER.indexOf(second.state) || (second.agent.stateSince || 0) - (first.agent.stateSince || 0))
    .slice(0, MAX_AGENTS)
    .map(({ agent, state }) => ({
      id: agent.id,
      name: cut(agent.name || title(agent.kind), MAX_NAME),
      kind: agent.kind,
      state,
      project: cut(agent.project, MAX_NAME),
      doing: cut(agent.activity || agent.task, MAX_LINE),
      session: agent.session,
      since: state === 'working' ? agent.turnStarted ?? agent.stateSince : agent.stateSince,
      talks: alive(agent) && agent.kind !== 'terminal',
    }));
}

export function phoneNote(decision: Decision, now: number): string | null {
  if (now - decision.since > FRESH_MS) return NOTES.stale;
  if (!decision.tool) return NOTES.open;
  if (CHANGE_TOOLS.includes(decision.tool.name)) return NOTES.change;
  if (decision.question.length > MAX_QUESTION || decision.tool.detail.length > MAX_DETAIL || decision.problem) return NOTES.long;
  return null;
}

export function requestsOf(overview: Overview | null, octo: OrchestratorView | null, bots: BotView[] | null, now: number): WatchRequest[] {
  if (!overview) return [];
  const asked = octo && octo.online && octo.enabled ? octo.decisions.filter(decision => decision.status === 'needsYou') : [];
  const byAgent = new Map(asked.map(decision => [decision.agent, decision]));
  const found: WatchRequest[] = [];
  for (const agent of overview.agents) {
    if (agentState(agent) !== 'needs') continue;
    const decision = byAgent.get(agent.id);
    if (decision) {
      const note = phoneNote(decision, now);
      found.push({
        key: `d${decision.id}`,
        kind: 'decision',
        decision: decision.id,
        agent: agent.id,
        bot: null,
        name: cut(agent.name || decision.name, MAX_NAME),
        agentKind: agent.kind,
        project: cut(agent.project || decision.project, MAX_NAME),
        question: cut(decision.question, MAX_QUESTION),
        detail: cut(decision.tool?.detail, MAX_DETAIL),
        since: decision.since,
        onWatch: note === null,
        note: note || '',
      });
    } else {
      found.push({
        key: `a${agent.id}`,
        kind: 'agent',
        decision: null,
        agent: agent.id,
        bot: null,
        name: cut(agent.name || title(agent.kind), MAX_NAME),
        agentKind: agent.kind,
        project: cut(agent.project, MAX_NAME),
        question: cut(agent.activity, MAX_QUESTION),
        detail: '',
        since: agent.stateSince ?? now,
        onWatch: false,
        note: NOTES.open,
      });
    }
  }
  for (const bot of bots || []) {
    if (bot.waiting === null || bot.waiting === undefined) continue;
    found.push({
      key: `b${bot.id}`,
      kind: 'bot',
      decision: null,
      agent: null,
      bot: bot.id,
      name: cut(bot.name, MAX_NAME),
      agentKind: bot.agent,
      project: cut(folderName(bot.folder), MAX_NAME),
      question: '',
      detail: '',
      since: bot.waiting,
      onWatch: false,
      note: NOTES.bot,
    });
  }
  return found.sort((first, second) => first.since - second.since).slice(0, MAX_REQUESTS);
}

export function runOf(bot: BotView): WatchRun | null {
  const last = bot.last;
  if (!last) return null;
  const text = cut(runLine(last).text, MAX_LINE);
  const result: WatchRunResult =
    last.result === 'passed' ? 'passed' : last.result === 'done' ? 'done' : last.result === 'running' ? 'running' : last.result === 'failed' || last.result === 'testsFailed' ? 'failed' : 'skipped';
  return { result, text, duration: last.duration ?? (last.ended ? last.ended - last.at : null), at: last.at };
}

export function botState(bot: BotView, now: number): WatchBotState {
  if (bot.waiting !== null && bot.waiting !== undefined) return 'needs';
  if (bot.running) return 'running';
  if (!bot.enabled || (typeof bot.pausedUntil === 'number' && bot.pausedUntil > now)) return 'paused';
  return 'idle';
}

const BOT_ORDER: WatchBotState[] = ['needs', 'running', 'idle', 'paused'];

export function botsOf(bots: BotView[] | null, now: number): WatchBot[] {
  return (bots || [])
    .map(bot => ({ bot, state: botState(bot, now) }))
    .sort((first, second) => BOT_ORDER.indexOf(first.state) - BOT_ORDER.indexOf(second.state) || (first.bot.nextDue ?? Infinity) - (second.bot.nextDue ?? Infinity))
    .slice(0, MAX_BOTS)
    .map(({ bot, state }) => ({
      id: bot.id,
      name: cut(bot.name, MAX_NAME),
      color: nameColor(bot),
      state,
      project: cut(folderName(bot.folder), MAX_NAME),
      next: typeof bot.nextDue === 'number' && bot.triggers.schedules.length ? bot.nextDue : null,
      last: runOf(bot),
    }));
}

export function usageOf(entries: UsageEntry[] | null): WatchUsage[] {
  return (entries || [])
    .filter(entry => entry.windows.length > 0 && !entry.problem)
    .slice(0, MAX_USAGE)
    .map(entry => ({ kind: entry.kind, name: title(entry.kind), window: entry.windows[0].label, used: Math.round(entry.windows[0].used), resetsAt: entry.windows[0].resetsAt }));
}

export function spendOf(report: SpendReport | null): WatchSpend | null {
  if (!report) return null;
  const days = report.days.slice(-SPEND_DAYS);
  return { total: days.reduce((sum, day) => sum + day.cost, 0), from: days[0]?.day || report.from, to: days[days.length - 1]?.day || report.to, days: days.map(day => day.cost) };
}

export function octoOf(view: OrchestratorView | null): WatchOcto | null {
  if (!view) return null;
  const said = [...view.chat].reverse().find(entry => entry.role === 'octo' && !entry.failed);
  return { online: view.online, enabled: view.enabled, thinking: view.thinking, said: said ? cut(said.text, MAX_SAID) : null };
}

export function focusOf(overview: Overview | null, now: number): { focused: boolean; until: number | null } {
  const rule = (overview?.mutes || []).find(entry => entry.target.kind === 'channel' && entry.target.value === 'phone' && (entry.until === null || entry.until === undefined || entry.until > now));
  return { focused: Boolean(rule), until: rule?.until ?? null };
}

function chosen(states: DeviceState[], selected: string | null): DeviceState | null {
  return states.find(state => state.device.id === selected) || states.find(state => state.phase === 'live') || states[0] || null;
}

export function emptySnapshot(linked: boolean, now: number): WatchSnapshot {
  return {
    v: WATCH_VERSION,
    at: now,
    linked,
    device: null,
    devices: [],
    agents: [],
    requests: [],
    bots: [],
    usage: [],
    spend: null,
    octo: null,
    focusUntil: null,
    focused: false,
    quiet: [],
    counts: { agents: 0, working: 0, needs: 0, bots: 0 },
  };
}

export function snapshotOf(input: SnapshotInput, now: number): WatchSnapshot {
  if (!input.linked) return emptySnapshot(false, now);
  const state = chosen(input.states, input.selected);
  const base = emptySnapshot(true, now);
  base.devices = input.states.map(entry => ({ id: entry.device.id, name: cut(entry.device.name, MAX_NAME), phase: watchPhase(entry.phase) }));
  if (!state) return base;
  const overview = state.overview;
  const agents = agentsOf(overview);
  const requests = requestsOf(overview, state.octo, state.bots, now);
  const focus = focusOf(overview, now);
  return {
    ...base,
    device: state.device.id,
    agents,
    requests,
    bots: botsOf(state.bots, now),
    usage: usageOf(state.usage),
    spend: spendOf(state.spend),
    octo: octoOf(state.octo),
    focusUntil: focus.until,
    focused: focus.focused,
    quiet: (overview?.quiet || []).filter(kind => ALERT_KINDS.includes(kind)),
    counts: {
      agents: overview ? overview.agents.filter(alive).length : 0,
      working: agents.filter(agent => agent.state === 'working').length,
      needs: requests.length,
      bots: state.bots ? state.bots.length : 0,
    },
  };
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function idOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID ? value : null;
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

export function askOf(text: string): WatchAsk | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const id = idOf(raw.id);
  const device = textOf(raw.device);
  switch (raw.type) {
    case 'link':
      return { type: 'link' };
    case 'refresh':
      return { type: 'refresh' };
    case 'select':
      return device ? { type: 'select', device } : null;
    case 'answer': {
      const decision = numberOf(raw.decision);
      return id && device && decision !== null && typeof raw.allow === 'boolean' ? { type: 'answer', id, device, decision, allow: raw.allow } : null;
    }
    case 'runBot': {
      const bot = numberOf(raw.bot);
      return id && device && bot !== null ? { type: 'runBot', id, device, bot } : null;
    }
    case 'say': {
      const agent = numberOf(raw.agent);
      const session = textOf(raw.session);
      const said = textOf(raw.text);
      return id && device && agent !== null && session !== null && said !== null ? { type: 'say', id, device, agent, session, text: said } : null;
    }
    case 'tellOcto': {
      const said = textOf(raw.text);
      return id && device && said !== null ? { type: 'tellOcto', id, device, text: said } : null;
    }
    case 'conversation': {
      const agent = numberOf(raw.agent);
      return device && agent !== null ? { type: 'conversation', device, agent } : null;
    }
    case 'open': {
      const agent = raw.agent === null || raw.agent === undefined ? null : numberOf(raw.agent);
      return device && (agent !== null || raw.agent === null || raw.agent === undefined) ? { type: 'open', device, agent } : null;
    }
    case 'focus': {
      const until = raw.until === null ? null : numberOf(raw.until);
      return id && device && (until !== null || raw.until === null) ? { type: 'focus', id, device, until } : null;
    }
    case 'quiet': {
      const kind = ALERT_KINDS.find(known => known === raw.kind);
      return id && device && kind && typeof raw.quiet === 'boolean' ? { type: 'quiet', id, device, kind, quiet: raw.quiet } : null;
    }
    default:
      return null;
  }
}

function fail(id: string, problem: string): Planned {
  return { kind: 'fail', id, problem };
}

export function plan(ask: WatchAsk, context: PlanContext): Planned {
  if (ask.type === 'link') return { kind: 'link' };
  if (!context.linked) return 'id' in ask ? fail(ask.id, PROBLEMS.unlinked) : { kind: 'ignore' };
  if (ask.type === 'refresh') return { kind: 'refresh' };
  const state = context.states.find(entry => entry.device.id === ask.device);
  if (ask.type === 'select') return state ? { kind: 'select', device: ask.device } : { kind: 'ignore' };
  if (ask.type === 'open') return state ? { kind: 'open', device: ask.device, agent: ask.agent } : { kind: 'ignore' };
  if (ask.type === 'conversation') {
    const agent = state?.overview?.agents.find(entry => entry.id === ask.agent);
    if (!state || state.phase !== 'live' || !agent) return { kind: 'ignore' };
    return { kind: 'ask', device: ask.device, agent: agent.id, message: { type: 'chat', agent: agent.id, session: agent.session || null, from: 0 } };
  }
  if (context.sent.has(ask.id)) return { kind: 'repeat', id: ask.id };
  if (!state) return fail(ask.id, PROBLEMS.unknown);
  if (state.phase !== 'live' || !state.overview) return fail(ask.id, PROBLEMS.offline);
  const send = (...messages: PhoneMsg[]): Planned => ({ kind: 'send', id: ask.id, device: ask.device, messages });
  switch (ask.type) {
    case 'answer': {
      const request = requestsOf(state.overview, state.octo, state.bots, context.now).find(entry => entry.decision === ask.decision);
      if (!request) return fail(ask.id, PROBLEMS.gone);
      if (!request.onWatch) return fail(ask.id, PROBLEMS.phoneOnly);
      return send(ask.allow ? answerMessage(ask.decision, 'allow') : answerMessage(ask.decision, 'keys', { keys: [DENY_KEY] }));
    }
    case 'runBot': {
      const bot = (state.bots || []).find(entry => entry.id === ask.bot);
      if (!bot) return fail(ask.id, PROBLEMS.noBot);
      if (bot.running) return fail(ask.id, PROBLEMS.running);
      return send({ type: 'runBot', id: bot.id }, { type: 'bots' });
    }
    case 'say': {
      const text = ask.text.trim();
      if (!text) return fail(ask.id, PROBLEMS.empty);
      if (text.length > MAX_SAY) return fail(ask.id, PROBLEMS.long);
      const agent = state.overview.agents.find(entry => entry.id === ask.agent);
      if (!agent || agent.session !== ask.session || !alive(agent) || agent.kind === 'terminal') return fail(ask.id, PROBLEMS.ended);
      return send({ type: 'enqueue', agent: agent.id, text, now: true });
    }
    case 'tellOcto': {
      const text = ask.text.trim();
      if (!text) return fail(ask.id, PROBLEMS.empty);
      if (text.length > MAX_SAY) return fail(ask.id, PROBLEMS.long);
      const message = chatMessage(state.octo, text);
      return message ? send(message) : fail(ask.id, PROBLEMS.octo);
    }
    case 'focus':
      if (ask.until === null) return send({ type: 'unmute', target: PHONE });
      if (ask.until <= context.now) return fail(ask.id, PROBLEMS.past);
      return send({ type: 'mute', target: PHONE, until: ask.until });
    case 'quiet':
      return send({ type: 'quiet', kind: ask.kind, quiet: ask.quiet });
  }
}

export function saidIn(items: ChatItem[]): string | null {
  const said = [...items].reverse().find(item => item.kind === 'text');
  return said && said.kind === 'text' ? cut(said.text, MAX_SAID) : null;
}

export type Saved = { linked: boolean; selected: string | null };

export function readSaved(value: unknown): Saved {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<Saved>;
  return { linked: saved.linked === true, selected: typeof saved.selected === 'string' ? saved.selected : null };
}

type Extras = { octo: OrchestratorView | null; bots: BotView[] | null; spend: SpendReport | null };
type Waiting = { device: string; agent: number; timer: ReturnType<typeof setTimeout> };

export type Confirm = (accept: () => void) => void;

export class WatchBridge {
  private saved: Saved = { linked: false, selected: null };
  private readonly extras = new Map<string, Extras>();
  private readonly sent: string[] = [];
  private readonly waiting: Waiting[] = [];
  private published: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;

  constructor(
    private readonly native: WatchModule | null,
    private readonly links: Pick<Links, 'store'>,
    private readonly confirm: Confirm,
    private readonly opened: (device: string, agent: number | null) => void,
    private readonly keep: (saved: Saved) => void,
  ) {}

  supported(): boolean {
    return Boolean(this.native);
  }

  restore(saved: Saved): void {
    this.saved = saved;
  }

  linked(): boolean {
    return this.saved.linked;
  }

  states(): DeviceState[] {
    const known = new Map(devices.get().map(device => [device.id, device]));
    const found: DeviceState[] = [];
    for (const link of this.links.store.get().values()) {
      const device = known.get(link.id);
      if (!device) continue;
      const state = link.store.get();
      const extras = this.extras.get(link.id) || { octo: null, bots: null, spend: null };
      found.push({ device, phase: state.phase, overview: state.overview, usage: state.usage, ...extras });
    }
    return found;
  }

  snapshot(now: number): WatchSnapshot {
    return snapshotOf({ linked: this.saved.linked, selected: this.saved.selected, states: this.states() }, now);
  }

  hear(device: string, message: BridgeMsg): void {
    const extras = this.extras.get(device) || { octo: null, bots: null, spend: null };
    if (message.type === 'orchestrator') this.extras.set(device, { ...extras, octo: readView(message) });
    else if (message.type === 'bots') this.extras.set(device, { ...extras, bots: readBots(message) });
    else if (message.type === 'spend') this.extras.set(device, { ...extras, spend: readSpend(message) });
    else if (message.type === 'chat') this.answerConversation(device, message.agent, saidIn(message.items));
    else if (message.type !== 'state' && message.type !== 'usage' && message.type !== 'welcome') return;
    this.schedule();
  }

  refresh(device: string | null): void {
    if (!this.saved.linked) return;
    const link = device ? [...this.links.store.get().values()].find(entry => entry.id === device) : null;
    const targets: DeviceLink[] = link ? [link] : [...this.links.store.get().values()];
    for (const target of targets) {
      if (target.store.get().phase !== 'live') {
        target.reconnectNow();
        continue;
      }
      target.send({ type: 'orchestrator' });
      target.send({ type: 'bots' });
      target.send({ type: 'spend', days: SPEND_DAYS });
    }
  }

  receive(text: string, now: number): void {
    const ask = askOf(text);
    if (!ask) return;
    const planned = plan(ask, { linked: this.saved.linked, states: this.states(), sent: new Set(this.sent), now });
    switch (planned.kind) {
      case 'link':
        if (this.saved.linked) this.publish(now);
        else this.confirm(() => this.accept());
        return;
      case 'refresh':
        this.refresh(null);
        this.publish(now);
        return;
      case 'select':
        this.change({ ...this.saved, selected: planned.device });
        this.refresh(planned.device);
        return;
      case 'open':
        this.opened(planned.device, planned.agent);
        return;
      case 'ask':
        this.link(planned.device)?.send(planned.message);
        this.expect(planned.device, planned.agent);
        return;
      case 'repeat':
        this.tell({ type: 'done', id: planned.id, ok: true, problem: null });
        return;
      case 'fail':
        this.tell({ type: 'done', id: planned.id, ok: false, problem: planned.problem });
        return;
      case 'send': {
        const link = this.link(planned.device);
        if (!link) {
          this.tell({ type: 'done', id: planned.id, ok: false, problem: PROBLEMS.offline });
          return;
        }
        for (const message of planned.messages) link.send(message);
        this.remember(planned.id);
        this.tell({ type: 'done', id: planned.id, ok: true, problem: null });
        return;
      }
      case 'ignore':
        return;
    }
  }

  schedule(): void {
    if (!this.native || this.timer) return;
    const wait = Math.max(0, this.last + PUBLISH_MS - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.publish(Date.now());
    }, wait);
  }

  publish(now: number): void {
    if (!this.native) return;
    const snapshot = this.snapshot(now);
    const body = JSON.stringify({ ...snapshot, at: 0 });
    if (body === this.published) return;
    this.published = body;
    this.last = now;
    this.native.publish(JSON.stringify(snapshot));
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const entry of this.waiting.splice(0)) clearTimeout(entry.timer);
  }

  private accept(): void {
    this.change({ ...this.saved, linked: true });
    this.refresh(null);
  }

  private change(saved: Saved): void {
    this.saved = saved;
    this.keep(saved);
    this.published = null;
    this.publish(Date.now());
  }

  private link(device: string): DeviceLink | null {
    return [...this.links.store.get().values()].find(entry => entry.id === device) || null;
  }

  private remember(id: string): void {
    this.sent.push(id);
    if (this.sent.length > SENT_KEPT) this.sent.splice(0, this.sent.length - SENT_KEPT);
  }

  private tell(news: WatchNews): void {
    this.native?.send(JSON.stringify(news));
  }

  private expect(device: string, agent: number): void {
    const timer = setTimeout(() => this.answerConversation(device, agent, null), CONVERSATION_MS);
    this.waiting.push({ device, agent, timer });
  }

  private answerConversation(device: string, agent: number, text: string | null): void {
    const index = this.waiting.findIndex(entry => entry.device === device && entry.agent === agent);
    if (index < 0) return;
    const [entry] = this.waiting.splice(index, 1);
    clearTimeout(entry.timer);
    this.tell({ type: 'conversation', device, agent, text });
  }
}

export async function loadWatch(bridge: WatchBridge): Promise<void> {
  bridge.restore(readSaved(await load<unknown>(STORE_NAME)));
}

export function keepWatch(saved: Saved): void {
  save(STORE_NAME, saved).catch(() => {});
}

export function confirmLink(accept: () => void): void {
  Alert.alert('Link your watch?', 'Your watch will show your agents, requests, bots and usage from this phone, and can answer requests.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Link', onPress: accept },
  ]);
}

export function watchWearables(links: Links, bridge: WatchBridge, native: WatchModule | null, now: () => number): void {
  if (!native) return;
  let stops: (() => void)[] = [];
  const watch = () => {
    stops.forEach(stop => stop());
    stops = [...links.store.get().values()].flatMap(link => [
      link.store.subscribe(() => bridge.schedule()),
      link.listen(message => bridge.hear(link.id, message)),
    ]);
    bridge.schedule();
  };
  links.store.subscribe(watch);
  devices.subscribe(() => bridge.schedule());
  native.addListener('ask', event => bridge.receive(event.text, now()));
  for (const text of native.drain()) bridge.receive(text, now());
  AppState.addEventListener('change', state => {
    if (state === 'active') bridge.refresh(null);
  });
  watch();
  bridge.refresh(null);
}

export const OPEN_BODY = 'Your watch sent this here to review on the phone.';

export function openFromWatch(device: string, agent: number | null): void {
  openDevice(device, agent === null ? undefined : agent);
  if (AppState.currentState === 'active') return;
  Notifications.scheduleNotificationAsync({ content: { title: 'Octo', body: OPEN_BODY, data: agent === null ? { device } : { device, agent } }, trigger: null }).catch(() => {});
}
