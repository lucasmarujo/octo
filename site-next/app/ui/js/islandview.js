import { column, groupByProject } from './format.js';

export const ISLAND_MAX_ROWS = 30;

const ORDER = ['needs', 'working', 'done', 'idle'];
const rank = (agent) => ORDER.indexOf(column(agent));

export function islandAgents(agents) {
  return agents.filter((agent) => agent.state !== 'exited');
}

export function islandCounts(agents, quiet = () => false, held = new Set()) {
  const counts = { total: agents.length, needs: 0, working: 0, done: 0, idle: 0 };
  for (const agent of agents) {
    const where = column(agent);
    if (where === 'done' && quiet(agent)) continue;
    if (where === 'needs' && held.has(agent.id)) continue;
    counts[where] += 1;
  }
  return counts;
}

export function islandGroups(agents, limit = ISLAND_MAX_ROWS) {
  const sorted = [...agents].sort((a, b) => rank(a) - rank(b));
  const shown = sorted.slice(0, limit);
  const groups = groupByProject(shown).sort((a, b) => rank(a.agents[0]) - rank(b.agents[0]));
  return { groups, more: sorted.length - shown.length, projects: new Set(agents.map((agent) => agent.project)).size };
}

export function islandShape(pill, panel, notch, open, { edge, offset }, viewport, held = false) {
  const rect = (size) => {
    const width = Math.min(size.width, viewport.width);
    const height = Math.min(size.height, viewport.height);
    const left = viewport.width - width;
    const top = viewport.height - height;
    const x = edge === 'left' ? 0 : edge === 'right' ? left : Math.min(left, Math.max(0, offset - width / 2));
    const y = edge === 'top' ? 0 : edge === 'bottom' ? top : Math.min(top, Math.max(0, offset - height / 2));
    return { x, y, width, height };
  };
  const collapsed = rect(pill);
  const expanded = held ? collapsed : rect(notch
    ? { width: Math.max(panel.width, pill.width), height: panel.height + notch.height }
    : panel);
  return { collapsed, expanded, shown: open ? expanded : collapsed };
}

export const ISLAND_BOT_ROWS = 3;
export const REMIND_AFTER_MS = 5 * 60_000;

const BOT_ORDER = ['waiting', 'running', 'next', 'other'];
const SECOND_MS = 1000;
const MINUTE_S = 60;
const HOUR_S = 3600;

const waitingBot = (bot) => bot.waiting !== null && bot.waiting !== undefined;

export function botPlace(bot, now) {
  if (waitingBot(bot)) return 'waiting';
  if (bot.running) return 'running';
  if (bot.enabled && !bot.pausedUntil && bot.nextDue && bot.nextDue > now) return 'next';
  return 'other';
}

export function islandBots(bots, now, snoozed = new Map(), limit = ISLAND_BOT_ROWS) {
  const rank = (bot) => BOT_ORDER.indexOf(botPlace(bot, now));
  const sorted = [...bots].sort((a, b) => rank(a) - rank(b) || (a.nextDue || 0) - (b.nextDue || 0) || a.id - b.id);
  const waiting = sorted.filter(waitingBot);
  const calling = waiting.filter((bot) => !(snoozed.get(bot.id) > now));
  return { total: bots.length, waiting, calling, rows: sorted.slice(0, limit) };
}

export function heldByBots(bots) {
  return new Set(bots.filter(waitingBot).map((bot) => bot.waiting));
}

export function pendingCount(agents, bots) {
  const held = heldByBots(bots);
  return agents.filter((agent) => agent.state === 'paused' && !agent.starting && !held.has(agent.id)).length + held.size;
}

export function pillMode(source, calling, dictating = false) {
  if (dictating) return 'voice';
  if (source && source.playback === 'playing') return 'music';
  return calling.length ? 'signal' : 'calm';
}

export function selectedSource(status) {
  return status && Array.isArray(status.sources) ? status.sources.find((source) => source.selected) || null : null;
}

export function trackKey(source) {
  return source ? JSON.stringify([source.id, source.title, source.artist, source.album]) : '';
}

export function trackAt(source, sampledAt, now) {
  if (!source || source.positionMs === null || source.positionMs === undefined) return null;
  const moved = source.playback === 'playing' ? Math.max(0, now - sampledAt) : 0;
  const at = source.positionMs + moved;
  return source.durationMs ? Math.min(at, source.durationMs) : at;
}

export function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS));
  const pad = (value) => String(value).padStart(2, '0');
  const [hours, minutes] = [Math.floor(seconds / HOUR_S), Math.floor(seconds / MINUTE_S) % MINUTE_S];
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds % MINUTE_S)}` : `${minutes}:${pad(seconds % MINUTE_S)}`;
}

export function mediaArt(previous, status) {
  const key = trackKey(selectedSource(status));
  if (key !== previous.key) return { key, art: status && status.art ? status.art : null };
  return status && status.art ? { key, art: status.art } : previous;
}
