import { duration, label, shortModel, versionAtLeast } from './format.js';
import { language, t } from './i18n.js';
import { formatTime, scheduleText } from './routines.js';
import { money } from './spendview.js';

export const FLOWS_SINCE = '0.2.80';
export const RUN_POLL_MS = 1_000;
export const SAVE_DELAY_MS = 600;
export const MAX_FLOW_NAME = 60;
export const MAX_COMMAND = 1_000;
export const MAX_ABOUT = 4_000;
export const MAX_TASK = 32_768;
export const MAX_TIMES = 20;
export const DEFAULT_TIMES = 3;
export const DEFAULT_LIMIT = 5_000_000;
export const MICRO = 1_000_000;
export const START = 'start';
export const BLOCK_WIDTH = 240;
export const BLOCK_HEIGHT = 60;
export const ROW = 104;
export const TOP = 28;
export const CENTER = 310;
export const CANVAS_WIDTH = 860;
export const CANVAS_HEIGHT = 640;
export const WORK_KINDS = ['agent', 'bot', 'test', 'condition', 'you', 'merge'];
export const JUDGES = ['claude', 'codex'];

const RAIL = 60;
const RADIUS = 10;
const ELBOW = 22;
const LABEL_WIDTH = 142;
const ACTIVE = ['starting', 'running', 'waiting', 'interrupted'];

export const KIND_TEXTS = { agent: t('Agent'), bot: t('Bot'), test: t('Test'), condition: t('If / else'), you: t('You'), merge: t('Merge') };

export const brandName = (kind) => label(kind).replace(/^./, (first) => first.toUpperCase());

export const flowsCapable = (version, remote) => !remote || versionAtLeast(version, FLOWS_SINCE);
export const flowsOf = (overview) => (overview && Array.isArray(overview.flows) ? overview.flows.filter(Boolean) : []);
export const flowsWaiting = (overview) => flowsOf(overview).filter((flow) => asks(flow.run)).length;
export const running = (run) => Boolean(run) && run.state === 'running';
export const asks = (run) => running(run) && run.asking !== null && run.asking !== undefined;

export function limitHint(draft, bots) {
  const used = new Set(draft.blocks.filter((block) => block.kind === 'bot').map((block) => bots.find((bot) => bot.id === block.bot)?.agent).filter(Boolean));
  const unread = [...used].filter((kind) => !JUDGES.includes(kind)).map(brandName);
  const parts = [t('Each run stops when it spends this much.')];
  if (used.has('codex')) parts.push(t('What a Codex bot spends is checked when its step ends.'));
  if (unread.length) parts.push(t('What bots of {names} spend does not count: they do not report it.', { names: unread.join(', ') }));
  return parts.join(' ');
}

export const flowsMessage = () => ({ type: 'flows' });
export const flowMessage = (id, run = null) => ({ type: 'flow', id, run });
export const readyFlowsMessage = () => ({ type: 'readyFlows' });
export const deleteFlowMessage = (id) => ({ type: 'deleteFlow', id });
export const runFlowMessage = (id, about) => ({ type: 'runFlow', id, about: about.trim() });
export const stopFlowMessage = (id) => ({ type: 'stopFlow', id });
export const answerFlowMessage = (id, block, allow, note = '') => ({ type: 'answerFlow', id, block, allow, note: note.trim() });

export function draftOf(flow) {
  const { name = '', schedules = [], paused = false, folder = '', separate = true, spendLimit = DEFAULT_LIMIT, blocks = [], edges = [] } = flow || {};
  return { name, schedules: structuredClone(schedules), paused, folder, separate, spendLimit, blocks: structuredClone(blocks), edges: structuredClone(edges) };
}

export const saveMessage = (id, draft) => (id === null ? { type: 'saveFlow', flow: draftOf(draft) } : { type: 'updateFlow', id, flow: draftOf(draft) });

export function blankDraft(folder = '') {
  return draftOf({ folder, blocks: [{ id: 1, name: '', x: CENTER, y: TOP, ...emptyWork('agent') }] });
}

export const draftFromReady = (ready, folder = '') => draftOf({ ...ready.plan, folder, name: ready.name });

export function freeName(name, taken) {
  const names = new Set(taken.map((known) => known.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let count = 2; ; count += 1) if (!names.has(`${name} ${count}`.toLowerCase())) return `${name} ${count}`;
}

export function emptyWork(kind) {
  const works = {
    agent: { kind: 'agent', agent: 'claude', model: null, autonomy: 'folderOnly', task: '', judges: false },
    bot: { kind: 'bot', bot: 0, task: '', judges: false },
    test: { kind: 'test', command: '' },
    condition: { kind: 'condition', check: { when: 'passed' } },
    you: { kind: 'you', question: '' },
    merge: { kind: 'merge' },
  };
  return works[kind];
}

export function reach(edges, from) {
  const next = new Map();
  for (const edge of edges) if (!edge.times) next.set(edge.from, [...(next.get(edge.from) || []), edge.to]);
  const seen = new Set([from]);
  const open = [from];
  while (open.length) for (const to of next.get(open.pop()) || []) if (!seen.has(to)) {
    seen.add(to);
    open.push(to);
  }
  return seen;
}

export function connect(draft, from, to, on = null) {
  if (from === to) return false;
  const back = reach(draft.edges, to).has(from);
  const way = on || (back ? 'failed' : 'passed');
  if (draft.edges.some((edge) => edge.from === from && edge.to === to && edge.on === way)) return false;
  draft.edges.push(back ? { from, to, on: way, times: DEFAULT_TIMES } : { from, to, on: way });
  return true;
}

export function disconnect(draft, edge) {
  draft.edges = draft.edges.filter((known) => known !== edge);
  dropEmptyLoops(draft);
}

function dropEmptyLoops(draft) {
  draft.edges = draft.edges.filter((edge) => !edge.times || reach(draft.edges, edge.to).has(edge.from));
}

export function addBlock(draft, kind, after = null) {
  const id = draft.blocks.reduce((most, block) => Math.max(most, block.id), 0) + 1;
  const parent = draft.blocks.find((block) => block.id === after) || lowest(draft.blocks);
  const spot = freeSpot(draft.blocks, parent);
  const block = { id, name: '', ...spot, ...emptyWork(kind) };
  draft.blocks.push(block);
  if (parent) draft.edges.push({ from: parent.id, to: id, on: 'passed' });
  if (kind === 'merge') draft.separate = true;
  return block;
}

const lowest = (blocks) => blocks.reduce((low, block) => (!low || block.y > low.y ? block : low), null);

function freeSpot(blocks, parent) {
  if (!parent) return { x: CENTER, y: TOP };
  const y = parent.y + ROW;
  const step = BLOCK_WIDTH + RAIL;
  const free = (x) => !blocks.some((block) => Math.abs(block.x - x) < BLOCK_WIDTH && Math.abs(block.y - y) < BLOCK_HEIGHT);
  for (let away = 0; away <= blocks.length; away += 1) {
    if (free(parent.x + step * away)) return { x: parent.x + step * away, y };
    if (parent.x - step * away >= 0 && free(parent.x - step * away)) return { x: parent.x - step * away, y };
  }
  return { x: parent.x, y: lowest(blocks).y + ROW };
}

export function removeBlock(draft, id) {
  const entering = draft.edges.filter((edge) => edge.to === id && !edge.times);
  const leaving = draft.edges.filter((edge) => edge.from === id && !edge.times && edge.on === 'passed');
  draft.blocks = draft.blocks.filter((block) => block.id !== id);
  draft.edges = draft.edges.filter((edge) => edge.from !== id && edge.to !== id);
  for (const before of entering) for (const after of leaving) {
    if (!draft.edges.some((edge) => edge.from === before.from && edge.to === after.to && edge.on === before.on)) draft.edges.push({ from: before.from, to: after.to, on: before.on });
  }
  dropEmptyLoops(draft);
}

export function roots(plan) {
  const entered = new Set(plan.edges.filter((edge) => !edge.times).map((edge) => edge.to));
  return plan.blocks.filter((block) => !entered.has(block.id));
}

export function inFlowOrder(plan) {
  const left = new Map(plan.blocks.map((block) => [block.id, 0]));
  const forward = plan.edges.filter((edge) => !edge.times);
  for (const edge of forward) left.set(edge.to, (left.get(edge.to) || 0) + 1);
  const known = new Map(plan.blocks.map((block) => [block.id, block]));
  const open = plan.blocks.filter((block) => !left.get(block.id));
  const sorted = [];
  while (open.length) {
    const block = open.shift();
    sorted.push(block);
    for (const edge of forward) if (edge.from === block.id) {
      left.set(edge.to, left.get(edge.to) - 1);
      if (!left.get(edge.to) && known.has(edge.to)) open.push(known.get(edge.to));
    }
  }
  return sorted.length === plan.blocks.length ? sorted : plan.blocks;
}

const firstLine = (text) => (text || '').trim().split(/(?<=[.!?])\s|\n/)[0].replace(/\.$/, '');

export function blockName(block, bots = []) {
  if (!block) return '';
  if (block.name) return block.name;
  if (block.kind === 'agent') return block.judges ? t('{agent} reviews', { agent: brandName(block.agent) }) : brandName(block.agent);
  if (block.kind === 'bot') return bots.find((bot) => bot.id === block.bot)?.name || t('Bot');
  return { test: t('Tests'), condition: t('If / else'), you: t('You approve'), merge: t('Merge') }[block.kind];
}

export function checkText(check) {
  if (check.when === 'spent') return t('If it spent more than {amount}', { amount: money(check.over) });
  return check.when === 'failed' ? t('If something failed') : t('If everything passed');
}

export function blockText(block) {
  if (block.kind === 'agent' || block.kind === 'bot') return firstLine(block.task) || (block.kind === 'bot' ? t('Follows its own instructions') : t('Write what to do'));
  if (block.kind === 'test') return block.command || t('Write the command');
  if (block.kind === 'condition') return checkText(block.check);
  if (block.kind === 'you') return firstLine(block.question) || t('The flow stops and waits');
  return t('Joins the current branch');
}

export function whoText(block) {
  const model = block.model ? shortModel(block.model) || block.model : null;
  return model ? `${brandName(block.agent)} · ${model}` : brandName(block.agent);
}

export function gapOf(draft, bots = null) {
  if (!draft.name.trim()) return { field: 'name', text: t('Give the flow a name') };
  if (!draft.folder.trim()) return { field: 'folder', text: t('Choose the folder of the flow') };
  if (!draft.spendLimit) return { field: 'limit', text: t('Say how much this flow may spend') };
  if (!draft.blocks.length) return { field: null, text: t('Add at least one block') };
  for (const block of draft.blocks) {
    if (block.kind === 'agent' && !block.task.trim()) return { block: block.id, field: 'task', text: t('{name}: write what to do', { name: blockName(block, bots || []) }) };
    if (block.kind === 'test' && !block.command.trim()) return { block: block.id, field: 'command', text: t('{name}: write the command', { name: blockName(block, bots || []) }) };
    if (block.kind === 'bot' && (!block.bot || (bots && !bots.some((bot) => bot.id === block.bot)))) return { block: block.id, field: 'bot', text: t('{name}: choose the bot', { name: KIND_TEXTS.bot }) };
  }
  if (!draft.separate && draft.blocks.some((block) => block.kind === 'merge')) return { field: 'folder', text: t('A merge needs a separate folder') };
  return null;
}

export function parseMoney(text) {
  const value = Number(String(text).trim().replace(/^\$/, '').replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? Math.round(value * MICRO) : null;
}

export const moneyField = (micro) => (micro ? String(Math.round((micro / MICRO) * 100) / 100) : '');

export function triggerText(flow) {
  if (!flow.schedules || !flow.schedules.length) return t('When you run it');
  const text = scheduleText(flow.schedules[0]);
  if (flow.paused) return t('{when} · paused', { when: text });
  return flow.schedules.length > 1 ? t('{when} and {count} more', { when: text, count: flow.schedules.length - 1 }) : text;
}

const sameDay = (left, right) => new Date(left).toDateString() === new Date(right).toDateString();
const clock = (at) => {
  const date = new Date(at);
  return formatTime(date.getHours() * 60 + date.getMinutes());
};

export function runStatus(run, now) {
  if (!run) return { tone: 'muted', text: t('Has not run yet') };
  if (asks(run)) return run.interrupted ? { tone: 'waiting', text: t('Interrupted. Your call') } : { tone: 'waiting', text: t('Waiting for you') };
  if (running(run)) return { tone: 'accent', text: t('Running · step {step} of {count}', { step: Math.min(run.of, run.done + 1), count: run.of }) };
  const time = clock(run.ended || run.at);
  const today = sameDay(run.ended || run.at, now);
  const day = new Date(run.ended || run.at).toLocaleDateString(language(), { day: '2-digit', month: '2-digit' });
  if (run.state === 'done') return { tone: 'done', text: today ? t('Passed today at {time}', { time }) : t('Passed on {day}', { day }) };
  if (run.state === 'failed') return { tone: 'lost', text: today ? t('Failed today at {time}', { time }) : t('Failed on {day}', { day }) };
  return { tone: 'muted', text: today ? t('Stopped today at {time}', { time }) : t('Stopped on {day}', { day }) };
}

export const briefOf = (run) => {
  const asking = run.steps.find((step) => step.state === 'waiting' || step.state === 'interrupted');
  const settled = run.steps.filter((step) => ['passed', 'failed', 'skipped'].includes(step.state)).length;
  return { ...run, done: settled, of: run.steps.length, asking: asking ? asking.block : null, interrupted: asking?.state === 'interrupted' };
};

export const runFacts = (run, now) => `${duration((run.ended || now) - run.at)} · ${money(run.spent)}`;

export function stepLook(step, block, now, hubText = (text) => text, paused = false) {
  const time = step?.at ? duration(Math.max(0, (step.ended || now) - step.at)) : '';
  const state = step?.state || 'pending';
  if (state === 'passed') return { tone: 'done', text: block.kind === 'you' ? t('You said yes') : t('Done · {time}', { time }) };
  if (state === 'failed') return { tone: 'lost', text: block.kind === 'condition' ? t('It was not so') : step.note ? hubText(step.note) : t('Failed') };
  if (state === 'skipped') return { tone: 'skipped', text: step.at ? t('Stopped') : t('Not needed') };
  if (state === 'waiting') return { tone: 'waiting', text: t('Waiting for you') };
  if (state === 'interrupted') return { tone: 'waiting', text: t('Interrupted') };
  if (state === 'starting') return { tone: 'accent', text: t('Starting…') };
  if (state === 'running' && paused) return { tone: 'waiting', text: t('Waiting for your answer') };
  if (state === 'running') return { tone: 'accent', text: t('Working · {time}', { time }) };
  return { tone: 'pending', text: block.kind === 'merge' ? t('After your yes') : t('Not started yet') };
}

export function happenedLine(entry, run, bots = [], hubText = (text) => text) {
  const named = (id) => blockName(run.plan.blocks.find((block) => block.id === id), bots);
  const name = named(entry.block);
  const note = entry.note ? hubText(entry.note) : '';
  const lines = {
    started: [run.scheduled ? t('The schedule started it') : t('You started it'), 'text'],
    began: [t('{name} started', { name }), 'text'],
    passed: [note ? t('{name} passed: {note}', { name, note }) : t('{name} passed', { name }), 'done'],
    failed: [note ? t('{name} failed: {note}', { name, note }) : t('{name} failed', { name }), 'lost'],
    wentBack: [t('Went back to {name}', { name: named(entry.to) }), 'lost'],
    asked: [t('It is your turn: {name}', { name }), 'waiting'],
    approved: [t('You said yes'), 'done'],
    denied: [t('You said no'), 'lost'],
    interrupted: [t('{name} was interrupted', { name }), 'waiting'],
    again: [t('{name} will run again', { name }), 'text'],
    done: [t('The flow finished'), 'done'],
    broke: [note ? t('The flow failed: {note}', { note }) : t('The flow failed'), 'lost'],
    stopped: [note ? t('The flow stopped: {note}', { note }) : t('The flow stopped'), 'muted'],
  };
  const [text, tone] = lines[entry.what] || [entry.what, 'text'];
  return { time: clock(entry.at), text, tone };
}

export function loopText(edge, used = null) {
  const most = t('Up to {count} times', { count: edge.times });
  if (used === null) return { title: edge.on === 'failed' ? t('Failed? Goes back.') : t('Goes back.'), text: most };
  if (!used) return { title: t('If it fails, goes back'), text: most };
  return { title: used === 1 ? t('Went back 1 time') : t('Went back {count} times', { count: used }), text: t('of up to {count}', { count: edge.times }) };
}

function elbow(x1, y1, x2, y2) {
  if (x1 === x2 && y2 > y1) return `M${x1} ${y1}V${y2}`;
  if (y2 - y1 < ELBOW) {
    const bend = Math.max(40, Math.abs(y2 - y1) / 2);
    return `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
  }
  const middle = y2 - ELBOW;
  const side = Math.sign(x2 - x1);
  const radius = Math.min(RADIUS, Math.abs(x2 - x1) / 2, middle - y1 > 0 ? middle - y1 : RADIUS, ELBOW);
  return `M${x1} ${y1}V${middle - radius}Q${x1} ${middle} ${x1 + side * radius} ${middle}H${x2 - side * radius}Q${x2} ${middle} ${x2} ${middle + radius}V${y2}`;
}

export function drawing(plan, loops = null) {
  const at = new Map(plan.blocks.map((block) => [block.id, { x: block.x, y: block.y + ROW }]));
  const lines = [];
  const labels = [];
  const first = roots(plan);
  const start = first.length === 1 ? { x: at.get(first[0].id).x, y: at.get(first[0].id).y - ROW } : { x: CENTER, y: TOP };
  for (const block of first) {
    const spot = at.get(block.id);
    lines.push({ from: START, to: block.id, tone: 'plain', path: elbow(start.x + BLOCK_WIDTH / 2, start.y + BLOCK_HEIGHT, spot.x + BLOCK_WIDTH / 2, spot.y) });
  }
  const rails = [];
  plan.edges.forEach((edge, index) => {
    const from = at.get(edge.from);
    const to = at.get(edge.to);
    if (!from || !to) return;
    if (!edge.times) {
      const x = from.x + BLOCK_WIDTH / 2 + (edge.on === 'failed' ? RAIL : 0);
      lines.push({ from: edge.from, to: edge.to, tone: edge.on === 'failed' ? 'failed' : 'plain', path: elbow(x, from.y + BLOCK_HEIGHT, to.x + BLOCK_WIDTH / 2 + (edge.on === 'failed' && from.x === to.x ? RAIL : 0), to.y) });
      if (edge.on === 'failed') labels.push({ kind: 'way', left: x + 8, top: from.y + BLOCK_HEIGHT + 4, title: plan.blocks.find((block) => block.id === edge.from)?.kind === 'condition' ? t('Otherwise') : t('If it fails') });
      return;
    }
    const top = Math.min(from.y, to.y) + BLOCK_HEIGHT / 2;
    const bottom = Math.max(from.y, to.y) + BLOCK_HEIGHT / 2;
    const between = [...at.values()].filter((spot) => spot.y + BLOCK_HEIGHT > top && spot.y < bottom);
    const side = rails.filter((rail) => rail.top < bottom && rail.bottom > top).length;
    const x = Math.min(from.x, to.x, ...between.map((spot) => spot.x)) - RAIL - side * (RAIL / 2);
    rails.push({ top, bottom });
    const down = Math.sign(to.y - from.y) || -1;
    const [y1, y2] = [from.y + BLOCK_HEIGHT / 2, to.y + BLOCK_HEIGHT / 2];
    lines.push({ from: edge.from, to: edge.to, tone: 'loop', arrow: `M${to.x - 7} ${y2 - 5}L${to.x - 1} ${y2}L${to.x - 7} ${y2 + 5}`, path: `M${from.x} ${y1}H${x + RADIUS}Q${x} ${y1} ${x} ${y1 + down * RADIUS}V${y2 - down * RADIUS}Q${x} ${y2} ${x + RADIUS} ${y2}H${to.x}` });
    labels.push({ kind: 'loop', left: x - 12 - LABEL_WIDTH, top: (y1 + y2) / 2 - 18, used: loops ? loops[index] || 0 : null, ...loopText(edge, loops ? loops[index] || 0 : null) });
  });
  const leftmost = Math.min(0, start.x, ...[...at.values()].map((spot) => spot.x), ...labels.map((entry) => entry.left - 24));
  const highest = Math.min(0, start.y - TOP);
  const rightmost = Math.max(start.x, ...[...at.values()].map((spot) => spot.x)) + BLOCK_WIDTH + TOP;
  const deepest = Math.max(start.y, ...[...at.values()].map((spot) => spot.y)) + BLOCK_HEIGHT + TOP;
  return { start, at, lines, labels, shift: { x: -leftmost, y: -highest }, width: Math.max(CANVAS_WIDTH, rightmost - leftmost), height: Math.max(CANVAS_HEIGHT, deepest - highest) };
}

export const stepActive = (step) => Boolean(step) && ACTIVE.includes(step.state);

const newsOf = (run) => {
  if (asks(run)) return `${run.id}:waiting:${run.asking}`;
  return run && ['done', 'failed'].includes(run.state) ? `${run.id}:${run.state}` : null;
};

export function flowNews(previous, overview) {
  if (!overview || !Array.isArray(overview.flows)) return { known: previous, fresh: [] };
  const known = new Map(flowsOf(overview).map((flow) => [flow.id, newsOf(flow.run)]));
  const fresh = previous ? flowsOf(overview).filter((flow) => known.get(flow.id) && previous.get(flow.id) !== known.get(flow.id)) : [];
  return { known, fresh };
}

const ALERT_STATES = { done: 'done', failed: 'lost' };

export const flowAlert = (flow) => ({ id: 0, name: flow.name, kind: 'terminal', state: ALERT_STATES[flow.run.state] || 'paused', cause: 'flow', session: '', project: '', cwd: '', activity: '' });

export function flowNotice(flow) {
  if (flow.run.state === 'done') return { text: t('{name} finished', { name: flow.name }), tone: 'success' };
  if (flow.run.state === 'failed') return { text: t('{name} failed', { name: flow.name }), tone: 'error' };
  return { text: t('{name} is waiting for you', { name: flow.name }), tone: 'warn' };
}
