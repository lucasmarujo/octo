export const AGENT_SIZE = { w: 640, h: 380 };
export const SUBAGENT_SIZE = { w: 460, h: 280 };
export const MIN_ZOOM = 0.06;
export const MAX_ZOOM = 2;
export const MAX_SHOWN_SUBAGENTS = 24;
export const MAX_LINES = 40;
const GAP = 32;
const PAD = 40;
const DROP = 72;
const COLUMNS = 3;
const ROW_WIDTH = 3200;
const CORNER = 8;
const FOLDER_GAP_X = 90;
const FOLDER_GAP_Y = 170;
const PACK_STEP = 200;
const PACK_SPREAD = 4;
const PACK_LABEL = 120;
const THICKNESS = [[0.7, 1], [0.42, 1.4], [0.26, 2], [0.16, 2.8]];
const THICKEST = 4;
const MAX_ITEM_LINES = 8;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const thicknessAt = (zoom) => THICKNESS.find(([from]) => zoom > from)?.[1] ?? THICKEST;
export const zoomToSlider = (zoom) => (Math.log(zoom / MIN_ZOOM) / Math.log(MAX_ZOOM / MIN_ZOOM)) * 100;
export const sliderToZoom = (value) => MIN_ZOOM * (MAX_ZOOM / MIN_ZOOM) ** (value / 100);

function blockSize(count) {
  const columns = Math.min(count, COLUMNS);
  const rows = Math.ceil(count / COLUMNS);
  return { w: Math.max(AGENT_SIZE.w, columns * SUBAGENT_SIZE.w + Math.max(0, columns - 1) * GAP), h: AGENT_SIZE.h + rows * (DROP + SUBAGENT_SIZE.h) };
}

function linePath(middle, bottom, to, top) {
  const turn = top - DROP / 2;
  if (Math.abs(to - middle) < 1) return `M${middle} ${bottom}V${top}`;
  return `M${middle} ${bottom}V${turn}H${to - Math.sign(to - middle) * CORNER}Q${to} ${turn} ${to} ${turn + CORNER}V${top}`;
}

export function layoutFolder(agents) {
  const blocks = agents.map((agent) => ({ ...agent, ...blockSize(agent.subs.length) })).sort((a, b) => b.h - a.h);
  const spots = new Map();
  let [x, y, tall, wide] = [PAD, PAD, 0, 0];
  for (const { key, subs, w, h } of blocks) {
    if (x > PAD && x + w > ROW_WIDTH) {
      x = PAD;
      y += tall + PAD;
      tall = 0;
    }
    const middle = x + w / 2;
    spots.set(key, { x: middle - AGENT_SIZE.w / 2, y });
    subs.forEach((sub, at) => {
      const row = Math.floor(at / COLUMNS);
      const inRow = Math.min(COLUMNS, subs.length - row * COLUMNS);
      const left = middle - (inRow * SUBAGENT_SIZE.w + (inRow - 1) * GAP) / 2 + (at % COLUMNS) * (SUBAGENT_SIZE.w + GAP);
      const top = y + AGENT_SIZE.h + DROP + row * (SUBAGENT_SIZE.h + DROP);
      spots.set(sub, { x: left, y: top, path: linePath(middle, y + AGENT_SIZE.h, left + SUBAGENT_SIZE.w / 2, top) });
    });
    x += w + PAD;
    tall = Math.max(tall, h);
    wide = Math.max(wide, x);
  }
  return { w: wide, h: y + tall + PAD, spots };
}

function pack(folders, limit) {
  let [x, y, tall, wide] = [0, 0, 0, 0];
  const places = {};
  for (const folder of [...folders].sort((a, b) => b.h - a.h)) {
    if (x && x + folder.w > limit) {
      x = 0;
      y += tall + FOLDER_GAP_Y;
      tall = 0;
    }
    places[folder.key] = [x, y];
    x += folder.w + FOLDER_GAP_X;
    tall = Math.max(tall, folder.h);
    wide = Math.max(wide, x - FOLDER_GAP_X);
  }
  return { places, w: wide, h: y + tall };
}

export function packFolders(folders, room) {
  if (!folders.length) return {};
  const widest = Math.max(...folders.map((folder) => folder.w));
  const scale = (plan) => Math.min(room.w / plan.w, room.h / (plan.h + PACK_LABEL));
  let best = null;
  for (let limit = widest; limit <= widest * PACK_SPREAD; limit += PACK_STEP) {
    const plan = pack(folders, limit);
    if (!best || scale(plan) > scale(best)) best = plan;
  }
  return best.places;
}

const overlaps = (a, b) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + FOLDER_GAP_Y / 2 && b.y < a.y + a.h + FOLDER_GAP_Y / 2;

export function keepPlaces(folders, saved) {
  const known = folders.filter((folder) => Array.isArray(saved[folder.key])).map((folder) => ({ ...folder, x: saved[folder.key][0], y: saved[folder.key][1] }));
  const set = [];
  const settle = (folder) => {
    let hit = set.find((other) => overlaps(folder, other));
    while (hit) {
      folder.y = hit.y + hit.h + FOLDER_GAP_Y;
      hit = set.find((other) => overlaps(folder, other));
    }
    set.push(folder);
  };
  known.sort((a, b) => a.y - b.y).forEach(settle);
  const left = known.length ? Math.min(...known.map((folder) => folder.x)) : 0;
  for (const folder of folders) {
    if (saved[folder.key]) continue;
    const bottom = set.length ? Math.max(...set.map((other) => other.y + other.h)) + FOLDER_GAP_Y : 0;
    settle({ ...folder, x: left, y: bottom });
  }
  return Object.fromEntries(set.map((folder) => [folder.key, [folder.x, folder.y]]));
}

export function turnStart(agent) {
  if (agent.turnStarted) return agent.turnStarted;
  return agent.lastTurn === null || agent.lastTurn === undefined ? null : agent.stateSince - agent.lastTurn;
}

export function shownSubagents(agent, history, since) {
  const running = agent.subagents || [];
  const live = new Set(running.map((sub) => sub.id));
  const finished = since === null ? [] : history.filter((sub) => !live.has(sub.id) && (sub.endedAt ?? sub.startedAt) >= since).map((sub) => (sub.state === 'working' ? { ...sub, state: 'done' } : sub));
  const room = Math.max(0, MAX_SHOWN_SUBAGENTS - running.length);
  const newest = finished.sort((a, b) => b.startedAt - a.startedAt).slice(0, room);
  return [...running.map((sub) => ({ ...sub, state: 'working' })), ...newest].slice(0, MAX_SHOWN_SUBAGENTS).sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

const clean = (text) => text.split('\n').filter((line) => line.trim()).slice(0, MAX_ITEM_LINES);

function itemLines(item) {
  if (item.kind === 'user') return clean(item.text).map((line, at) => [at ? `  ${line}` : `> ${line}`, 'said']);
  if (item.kind === 'text') return clean(item.text).map((line, at) => [at ? `  ${line}` : `● ${line}`, '']);
  if (item.kind === 'step') return [[`● ${item.tool}${item.detail ? `(${item.detail})` : ''}`, 'step']];
  return item.summary ? [[`  ⎿ ${item.summary}`, item.failed ? 'bad' : 'dim']] : [];
}

export function transcriptLines(before, page) {
  const kept = page.reset ? [] : before;
  return [...kept, ...page.items.flatMap(itemLines)].slice(-MAX_LINES);
}
