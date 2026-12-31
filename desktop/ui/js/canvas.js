import { agentIcon, tools } from './board.js';
import { BACK_LIQUID, SPACE_GLASS, canvasLook } from './canvaslook.js';
import { AGENT_SIZE, MAX_ZOOM, MIN_ZOOM, SUBAGENT_SIZE, clamp, keepPlaces, layoutFolder, packFolders, shownSubagents, sliderToZoom, thicknessAt, transcriptLines, turnStart, zoomToSlider } from './canvaslayout.js';
import { drawPanel } from './canvaspanel.js';
import { UI_KINDS } from './chat.js';
import { answerOf } from './chatfeed.js';
import { deviceStorage } from './device.js';
import { $, h, place, svg } from './dom.js';
import { noMatches } from './filterbar.js';
import { activity, alive, column, duration, elapsed, groupByProject, kindColor, label, plural, previewRows } from './format.js';
import { openInTab } from './grid.js';
import { t } from './i18n.js';
import { ICON_SLIDERS } from './icons.js';
import { Liquid, MAX_BOXES } from './liquid.js';
import { reducedMotion, slideThumb } from './motion.js';
import { queueMessage } from './queue.js';
import { now, state, visible } from './state.js';
import { Terminal, run } from './terminal.js';
import { shownAccent, shownTheme } from './theme.js';
import { toast } from './toast.js';
import { call, send } from './transport.js';

const PLACES_KEY = 'octo.canvasPlaces';
const SVG = 'http://www.w3.org/2000/svg';
const LINE_HEIGHT = 1.4;
const HEAD_HEIGHT = 28;
const NOW_HEIGHT = 28;
const LABEL_SIZE = 15;
const LABEL_MOST = 7;
const LABEL_ROOM = 90;
const SETTLE_MS = 110;
const NAMES_MS = 400;
const FLIGHT_MS = 520;
const DRAG_FROM = 4;
const BAR_ROOM = 40;
const NEAR_ZOOM = 0.8;
const SPACE_ZOOM = 1.6;
const STEP_ZOOM = 1.25;
const LINE_PIXELS = 16;
const WHEEL_MOST = 240;
const WHEEL_RATE = 0.0016;
const WHEEL_FAST = 0.01;
const DOTS = 24;
const FLOW_SECONDS = 0.7;
const TURN_SECONDS = 3;
const READS_AT_ONCE = 2;
const READS_PER_TICK = 6;
const HOLD = '.canvas-live, .card-tools, .canvas-bar, .canvas-panel, input, button';
const TONES = { needs: 'need', working: 'work', done: 'done', idle: 'idle' };

const items = new Map();
const folders = new Map();
const histories = new Map();
const turns = new Map();
const camera = { x: 0, y: 0, z: 0.3, flight: 0 };
const room = { w: 0, h: 0 };
const live = { agent: null, host: null, terminal: null };
const visits = { work: 0, need: 0 };
let parts = null;
let handlers = null;
let liquid = null;
let session = null;
let layout = '';
let mode = 'all';
let focus = null;
let space = null;
let press = null;
let over = null;
let thickness = 1;
let drawn = 0;
let named = 0;
let settling = 0;
let aligning = 0;
let flows = [];
let reading = 0;
let shown = false;

const list = () => [...folders.values()];
const world = () => parts.world;
const boxOf = (item) => ({ x: item.folder.x + item.x, y: item.folder.y + item.y, w: item.w, h: item.h });

function inView({ x, y, w, h: tall }) {
  const [left, top] = [x * camera.z + camera.x, y * camera.z + camera.y];
  return left < room.w && top < room.h && left + w * camera.z > 0 && top + tall * camera.z > 0;
}

function colorsNow() {
  const light = shownTheme() === 'light';
  const ground = getComputedStyle(document.documentElement).getPropertyValue('--canvas-ground').trim();
  return { accent: shownAccent(), ground, light };
}

let colors = null;

function scene() {
  const glass = canvasLook().space === SPACE_GLASS;
  const seen = glass ? list().filter((folder) => inView(folder)).slice(0, MAX_BOXES) : [];
  return { camera, room, look: canvasLook(), colors, folders: seen, space };
}

function paintLook() {
  if (!parts) return;
  const look = canvasLook();
  const host = $('canvas');
  const wet = look.back === BACK_LIQUID && liquid.works();
  colors = colorsNow();
  host.classList.toggle('wet', wet);
  host.classList.toggle('glass', look.space === SPACE_GLASS);
  world().style.setProperty('--flow', `${FLOW_SECONDS / look.flow}s`);
  world().style.setProperty('--turn', `${TURN_SECONDS / look.turn}s`);
  world().style.setProperty('--glow', `${look.glow * 100}%`);
  if (wet && shown) liquid.start();
  else liquid.stop();
  if (parts.letter !== look.letter) {
    parts.letter = look.letter;
    world().style.setProperty('--letter', `${look.letter}px`);
    if (live.terminal) live.terminal.resizeFont(look.letter);
    for (const item of items.values()) drawBody(item);
  }
  align();
}

function align() {
  if (aligning || world().classList.contains('moving')) return;
  aligning = requestAnimationFrame(() => {
    aligning = 0;
    flows = world().getAnimations({ subtree: true }).filter((motion) => motion.animationName === 'canvas-flow');
    for (const motion of flows) motion.startTime = 0;
  });
}

function sizeNames() {
  named = performance.now();
  const size = `${LABEL_SIZE * Math.min(1 / camera.z, LABEL_MOST)}px`;
  for (const folder of folders.values()) folder.title.style.fontSize = size;
}

function thicken(node) {
  node.style.setProperty('--k', String(thickness));
}

function thickenAll() {
  for (const folder of folders.values()) thicken(folder.node);
  for (const item of items.values()) {
    thicken(item.ring);
    if (item.path) thicken(item.path);
  }
}

function settle() {
  if (camera.z === drawn) return;
  drawn = camera.z;
  if (performance.now() - named > NAMES_MS) sizeNames();
  if (!world().classList.contains('moving')) {
    world().classList.add('moving');
    for (const motion of flows) motion.pause();
  }
  clearTimeout(settling);
  settling = setTimeout(() => {
    sizeNames();
    world().classList.remove('moving');
    align();
  }, SETTLE_MS);
}

function draw() {
  const { x, y, z } = camera;
  world().style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  const dots = DOTS * z * 2 ** Math.round(Math.log2(1 / z));
  $('canvas').style.backgroundSize = `${dots}px ${dots}px`;
  $('canvas').style.backgroundPosition = `${x}px ${y}px`;
  const next = thicknessAt(z);
  if (next !== thickness) {
    thickness = next;
    thickenAll();
  }
  settle();
  parts.percent.textContent = `${Math.round(z * 100)}%`;
  parts.zoom.value = String(zoomToSlider(z));
}

function halt() {
  cancelAnimationFrame(camera.flight);
  camera.flight = 0;
}

function zoomAt(zoom, x = room.w / 2, y = room.h / 2) {
  halt();
  mode = 'free';
  const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const rate = next / camera.z;
  camera.x = x - (x - camera.x) * rate;
  camera.y = y - (y - camera.y) * rate;
  camera.z = next;
  draw();
}

function fly(target, animated) {
  halt();
  if (!animated || reducedMotion()) {
    Object.assign(camera, target);
    draw();
    return;
  }
  const [halfW, halfH, start] = [room.w / 2, room.h / 2, performance.now()];
  const centre = ({ x, y, z }) => ({ x: (halfW - x) / z, y: (halfH - y) / z, z });
  const [from, to] = [centre(camera), centre(target)];
  const frame = (at) => {
    const part = clamp((at - start) / FLIGHT_MS, 0, 1);
    const ease = 1 - (1 - part) ** 4;
    const z = from.z * (to.z / from.z) ** ease;
    const travel = Math.abs(to.z - from.z) < 1e-4 ? ease : (1 / from.z - 1 / z) / (1 / from.z - 1 / to.z);
    camera.z = z;
    camera.x = halfW - (from.x + (to.x - from.x) * travel) * z;
    camera.y = halfH - (from.y + (to.y - from.y) * travel) * z;
    draw();
    camera.flight = part < 1 ? requestAnimationFrame(frame) : 0;
  };
  camera.flight = requestAnimationFrame(frame);
}

function frameOf({ x, y, w, h: tall }, margin, most) {
  const z = clamp(Math.min((room.w - margin * 2) / w, (room.h - margin * 2 - BAR_ROOM) / tall), MIN_ZOOM, most);
  return { x: (room.w - w * z) / 2 - x * z, y: (room.h - BAR_ROOM - tall * z) / 2 - y * z, z };
}

function refit(animated) {
  if (!room.w || !folders.size) return;
  if (mode === 'item' && focus) {
    fly(frameOf(boxOf(focus), 40, 1), animated);
  } else if (mode === 'space' && space) {
    fly(frameOf({ x: space.x, y: space.y - 50, w: space.w, h: space.h + 50 }, 48, SPACE_ZOOM), animated);
  } else if (mode === 'all') {
    const all = list();
    const [left, top] = [Math.min(...all.map((folder) => folder.x)), Math.min(...all.map((folder) => folder.y)) - LABEL_ROOM];
    const [right, bottom] = [Math.max(...all.map((folder) => folder.x + folder.w)), Math.max(...all.map((folder) => folder.y + folder.h))];
    fly(frameOf({ x: left, y: top, w: right - left, h: bottom - top }, 36, 1), animated);
  }
}

function hint() {
  const words = [];
  if (focus) {
    const target = focus.sub ? t('{role} of {name}', { role: focus.name, name: focus.agent.name }) : focus.name;
    words.push(`${t(focus.sub ? 'You write to' : 'You type in')} `, h('b', null, target), ` · ${focus.sub ? t('Esc goes back to all') : t('Ctrl ] goes back to all')}`);
  } else if (space) {
    words.push(`${t('You are in the project')} `, h('b', null, space.name), ` · ${t('Click an agent to get closer')} · ${t('Esc goes back to all')}`);
  } else {
    words.push(t('Drag to move · Scroll to zoom · Click a project or an agent to get closer · Drag the name of a project to move it'));
  }
  parts.hint.replaceChildren(...words);
}

function setSpace(folder) {
  if (space) space.node.classList.remove('focus');
  space = folder;
  world().classList.toggle('in-folder', Boolean(folder));
  if (folder) folder.node.classList.add('focus');
}

function setFocus(item) {
  setSpace(null);
  if (focus && focus !== item) {
    focus.node.classList.remove('focus');
    if (live.agent !== null) letGo();
  }
  focus = item;
  world().classList.toggle('focused', Boolean(item));
  if (item) item.node.classList.add('focus');
}

function showAll(animated = true) {
  setFocus(null);
  mode = 'all';
  hint();
  refit(animated);
  if ($('canvas').contains(document.activeElement)) $('canvas').focus();
}

function enter(folder) {
  setFocus(null);
  setSpace(folder);
  mode = 'space';
  hint();
  refit(true);
  $('canvas').focus();
}

function comfortable(item) {
  if (camera.z < NEAR_ZOOM) return false;
  const box = boxOf(item);
  const [left, top] = [box.x * camera.z + camera.x, box.y * camera.z + camera.y];
  return left >= 0 && top >= 0 && left + box.w * camera.z <= room.w && top + box.h * camera.z <= room.h - BAR_ROOM - 20;
}

function approach(item) {
  setFocus(item);
  hint();
  if (!comfortable(item)) {
    mode = 'item';
    refit(true);
  }
  if (item.sub) item.input.focus({ preventScroll: true });
  else holdTerminal(item);
}

function holdTerminal(item) {
  const { agent } = item;
  if (!alive(agent) || agent.starting) {
    item.node.focus({ preventScroll: true });
    return;
  }
  if (live.agent !== agent.id) {
    if (live.agent !== null) letGo();
    live.agent = agent.id;
    live.host = live.host || h('div', { class: 'grid-term' });
    item.node.classList.add('live');
    item.live.replaceChildren(live.host);
    live.terminal = live.terminal || new Terminal(live.host, handlers.term, { fontSize: canvasLook().letter });
    openTerminal();
  }
  live.terminal.focus();
}

function openTerminal() {
  live.terminal.open(live.agent).catch((err) => toast(t('could not open the terminal: {error}', { error: err }), 'error'));
}

function letGo() {
  const item = items.get(agentKey(live.agent));
  live.agent = null;
  live.terminal.close();
  live.host.remove();
  if (item) item.node.classList.remove('live');
}

export function canvasBack() {
  showAll();
}

export function deactivateCanvas() {
  shown = false;
  if (!parts) return;
  liquid.stop();
  halt();
  if (focus) setFocus(null);
  if (mode === 'item') mode = 'all';
  hint();
}

const agentKey = (id) => `agent:${id}`;
const subKey = (agent, sub) => `sub:${agent.id}:${sub.id}`;

function writeToSubagent(item) {
  const text = item.input.value.trim();
  if (!text) return;
  const message = queueMessage(item.agent, t('For the subagent {role} ({task}): {text}', { role: item.sub.role, task: item.sub.description, text }));
  if (!message) {
    toast(t('{name} cannot take this message now.', { name: item.agent.name }), 'warn');
    return;
  }
  send(message);
  item.input.value = '';
  toast(message.now ? t('Sent to {name}', { name: item.agent.name }) : t('{name} reads it when the current turn ends.', { name: item.agent.name }), 'info');
}

function makeItem(key, agent, sub) {
  const size = sub ? SUBAGENT_SIZE : AGENT_SIZE;
  const item = { key, agent, sub, folder: null, x: 0, y: 0, ...size, lines: [], next: 0, read: 0, done: false, signature: '', body: '' };
  item.head = h('div', { class: 'canvas-card-head' });
  item.screen = h('div', { class: 'canvas-card-screen' });
  const inside = h('div', { class: 'canvas-card-in' }, item.head, item.screen);
  if (sub) {
    item.doing = h('div', { class: 'canvas-card-now' });
    item.input = h('input', {
      type: 'text',
      spellcheck: 'false',
      autocomplete: 'off',
      onkeydown: (event) => {
        if (event.key === 'Enter' && !event.isComposing) writeToSubagent(item);
        else if (event.key === 'Escape') showAll();
        else return;
        event.preventDefault();
        event.stopPropagation();
      },
    });
    inside.append(item.doing, h('label', { class: 'canvas-card-prompt' }, h('span', { 'aria-hidden': 'true' }, '>'), item.input));
  } else {
    item.live = h('div', { class: 'canvas-live' });
    inside.append(item.live);
  }
  item.ring = h('div', { class: 'canvas-ring' });
  thicken(item.ring);
  const data = sub ? { sub: sub.id } : { agent: String(agent.id) };
  item.node = h(
    'article',
    {
      class: sub ? 'canvas-card sub' : 'canvas-card',
      tabindex: '0',
      dataset: data,
      style: `width:${size.w}px;height:${size.h}px;--delay:${-Math.random() * TURN_SECONDS}s`,
      onkeydown: (event) => {
        if (event.key !== 'Enter' || event.target !== item.node) return;
        event.preventDefault();
        approach(item);
      },
    },
    item.ring,
    inside,
  );
  if (sub) {
    item.path = document.createElementNS(SVG, 'path');
    thicken(item.path);
  }
  items.set(key, item);
  return item;
}

function toneOf(item) {
  if (item.sub) return item.sub.state === 'working' ? 'work' : item.sub.state === 'done' ? 'done' : 'idle';
  return item.agent.state === 'lost' ? 'lost' : TONES[column(item.agent)];
}

function timeOf(item) {
  if (item.sub) return duration((item.sub.state === 'working' ? now() : item.sub.endedAt ?? now()) - item.sub.startedAt);
  return elapsed(item.agent, now())?.text || '';
}

function drawHead(item) {
  const { agent, sub } = item;
  item.name = sub ? sub.role : agent.name;
  item.time = h('span', { class: 'canvas-card-time' }, timeOf(item));
  const nodes = sub
    ? [h('span', { class: 'canvas-card-dot' }), h('span', { class: 'canvas-card-name' }, sub.role), item.time]
    : [agentIcon(agent), h('span', { class: 'canvas-card-name' }, agent.name), h('span', { class: 'canvas-card-kind', style: `color:${kindColor(agent.kind)}` }, label(agent.kind)), item.time];
  item.head.replaceChildren(...nodes);
  if (!sub) {
    const toolbar = tools(agent);
    toolbar.prepend(openInTab(agent, handlers));
    item.head.append(toolbar);
  }
}

function paint(item) {
  const { agent, sub } = item;
  const tone = toneOf(item);
  const signature = JSON.stringify(sub ? [tone, sub.role, sub.description, sub.activity] : [tone, agent.name, agent.kind, agent.state, agent.starting, agent.project]);
  if (signature === item.signature) return;
  item.signature = signature;
  const was = item.tone;
  if (was) item.node.classList.remove(was);
  item.tone = tone;
  item.node.classList.add(tone);
  drawHead(item);
  if (sub) {
    item.node.title = [sub.role, sub.description].filter(Boolean).join(' · ');
    item.doing.textContent = sub.state === 'working' ? sub.activity || sub.description || t('Working') : sub.state === 'done' ? t('Finished') : t('Stopped');
    item.input.setAttribute('aria-label', t('Message about {role}', { role: sub.role }));
    item.path.setAttribute('class', tone === 'work' ? 'flow' : 'still');
    if (tone === 'work' && was !== 'work') align();
    if (was === 'work' && tone !== 'work') item.done = false;
  }
}

function rowsOf(item) {
  const room_ = item.h - HEAD_HEIGHT - (item.sub ? NOW_HEIGHT : 0);
  return previewRows(room_, canvasLook().letter * LINE_HEIGHT);
}

function bodyOf(item) {
  if (item.sub) {
    const lines = item.lines.length ? item.lines : [[item.sub.description || item.sub.activity, 'dim']];
    return lines.slice(-rowsOf(item)).map(([text, tone]) => ({ text, tone }));
  }
  if (alive(item.agent) && item.lines.length) return item.lines.slice(-rowsOf(item)).map((runs) => ({ runs }));
  const doing = activity(item.agent);
  return [{ text: doing.text, tone: doing.tone }];
}

function drawBody(item) {
  const lines = bodyOf(item);
  const signature = JSON.stringify(lines);
  if (signature === item.body) return;
  item.body = signature;
  item.screen.replaceChildren(...lines.map(({ runs, text, tone }) => h('div', { class: tone || null }, runs ? runs.map(run) : text || '')));
}

function makeFolder(key, name) {
  const lines = document.createElementNS(SVG, 'svg');
  lines.setAttribute('class', 'canvas-lines');
  const title = h('div', { class: 'canvas-folder-name' });
  const folder = { key, name, x: 0, y: 0, w: 0, h: 0, agents: [], lines, title, signature: '' };
  folder.node = h('section', { class: 'canvas-folder', dataset: { folder: key } }, title, lines);
  title.style.fontSize = `${LABEL_SIZE * Math.min(1 / camera.z, LABEL_MOST)}px`;
  thicken(folder.node);
  folders.set(key, folder);
  return folder;
}

function nameFolder(folder) {
  const working = folder.agents.filter((item) => item.tone === 'work').length;
  const waiting = folder.agents.filter((item) => item.tone === 'need').length;
  const signature = [folder.agents.length, working, waiting].join();
  if (signature === folder.signature) return;
  folder.signature = signature;
  folder.title.replaceChildren(
    h('b', null, folder.name),
    h('span', null, plural(folder.agents.length, t('agent'), t('agents'))),
    working ? h('span', { class: 'work' }, t('{count} working', { count: working })) : '',
    waiting ? h('span', { class: 'need' }, waiting === 1 ? t('{count} needs you', { count: waiting }) : t('{count} need you', { count: waiting })) : '',
  );
}

function moveFolder(folder, x, y) {
  folder.x = x;
  folder.y = y;
  folder.node.style.left = `${x}px`;
  folder.node.style.top = `${y}px`;
}

function savedPlaces() {
  const saved = deviceStorage.json(PLACES_KEY, {});
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
}

function savePlaces(places) {
  const saved = savedPlaces();
  if (places) saved[session] = places;
  else delete saved[session];
  deviceStorage.set(PLACES_KEY, JSON.stringify(saved));
}

function arrange() {
  for (const folder of folders.values()) {
    const plan = layoutFolder(folder.agents.map((item) => ({ key: item.key, subs: item.subs.map((sub) => sub.key) })));
    folder.w = plan.w;
    folder.h = plan.h;
    folder.node.style.width = `${plan.w}px`;
    folder.node.style.height = `${plan.h}px`;
    for (const [key, spot] of plan.spots) {
      const item = items.get(key);
      item.x = spot.x;
      item.y = spot.y;
      item.node.style.left = `${spot.x}px`;
      item.node.style.top = `${spot.y}px`;
      if (spot.path) item.path.setAttribute('d', spot.path);
    }
  }
  const saved = savedPlaces()[session];
  const places = saved ? keepPlaces(list(), saved) : packFolders(list(), room.w ? room : { w: 16, h: 10 });
  for (const folder of folders.values()) moveFolder(folder, ...places[folder.key]);
}

function anchor() {
  if (focus) return { folder: focus.folder, item: focus, ...boxOf(focus) };
  const [x, y] = [(room.w / 2 - camera.x) / camera.z, (room.h / 2 - camera.y) / camera.z];
  const near = list().sort((a, b) => Math.hypot(a.x + a.w / 2 - x, a.y + a.h / 2 - y) - Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y))[0];
  return near ? { folder: near, item: null, x: near.x, y: near.y } : null;
}

function rearrange() {
  const held = drawn ? anchor() : null;
  arrange();
  align();
  if (mode === 'all' || mode === 'space') {
    refit(drawn > 0);
    return;
  }
  if (!held || !folders.has(held.folder.key)) return;
  const spot = held.item && items.has(held.item.key) ? boxOf(held.item) : held.folder;
  camera.x += (held.x - spot.x) * camera.z;
  camera.y += (held.y - spot.y) * camera.z;
  draw();
}

function subagentsOf(agent) {
  const start = turnStart(agent);
  if (start !== null) turns.set(agent.id, start);
  return shownSubagents(agent, histories.get(agent.id)?.list || [], turns.get(agent.id) ?? null);
}

function gather() {
  const agents = visible().sort((a, b) => a.id - b.id);
  const keptItems = new Set();
  const keptFolders = new Set();
  for (const group of groupByProject(agents)) {
    const key = group.project || '';
    const folder = folders.get(key) || makeFolder(key, group.project || t('No project'));
    keptFolders.add(key);
    folder.agents = group.agents.map((agent) => {
      const item = items.get(agentKey(agent.id)) || makeItem(agentKey(agent.id), agent, null);
      Object.assign(item, { agent, folder });
      keptItems.add(item.key);
      item.subs = subagentsOf(agent).map((sub) => {
        const child = items.get(subKey(agent, sub)) || makeItem(subKey(agent, sub), agent, sub);
        Object.assign(child, { agent, sub, folder });
        keptItems.add(child.key);
        return child;
      });
      return item;
    });
  }
  for (const [key, item] of items) {
    if (keptItems.has(key)) continue;
    if (focus === item) {
      setFocus(null);
      mode = 'all';
    }
    items.delete(key);
  }
  for (const [key, folder] of folders) {
    if (keptFolders.has(key)) continue;
    if (space === folder) {
      setSpace(null);
      mode = 'all';
    }
    folders.delete(key);
  }
  const ids = new Set(agents.map((agent) => agent.id));
  for (const known of [histories, turns]) for (const id of known.keys()) if (!ids.has(id)) known.delete(id);
}

function mount() {
  for (const folder of folders.values()) {
    const members = folder.agents.flatMap((item) => [item, ...item.subs]);
    place(folder.lines, folder.agents.flatMap((item) => item.subs).sort((a, b) => Number(a.tone === 'work') - Number(b.tone === 'work')).map((item) => item.path));
    attach(folder.node, [folder.title, folder.lines, ...members.map((item) => item.node)]);
  }
  attach(world(), list().map((folder) => folder.node));
}

function attach(parent, nodes) {
  const wanted = new Set(nodes);
  for (const child of [...parent.children]) if (!wanted.has(child)) child.remove();
  for (const node of nodes) if (node.parentElement !== parent) parent.append(node);
}

function renderJumps() {
  const agents = [...items.values()].filter((item) => !item.sub);
  const count = (tone) => agents.filter((item) => item.tone === tone).length;
  const [working, waiting] = [count('work'), count('need')];
  const [work, need] = $('canvas-jumps').children;
  work.hidden = working === 0;
  work.textContent = t('{count} working', { count: working });
  need.hidden = waiting === 0;
  need.textContent = waiting === 1 ? t('{count} needs you', { count: waiting }) : t('{count} need you', { count: waiting });
}

function visit(tone) {
  const found = [...items.values()].filter((item) => !item.sub && item.tone === tone);
  if (!found.length) return;
  approach(found[visits[tone] % found.length]);
  visits[tone] += 1;
}

function build() {
  const host = $('canvas');
  const button = (text, onclick, ...more) => h('button', { class: 'canvas-box', type: 'button', onclick }, text, ...more);
  const surface = h('canvas', { class: 'canvas-liquid', 'aria-hidden': 'true' });
  const panel = h('div', { class: 'canvas-panel', role: 'group', 'aria-label': t('Canvas appearance'), hidden: true });
  const zoom = h('input', { class: 'canvas-range', type: 'range', min: '0', max: '100', step: 'any', 'aria-label': t('Zoom'), oninput: (event) => zoomAt(sliderToZoom(Number(event.target.value))) });
  const percent = h('output', null);
  const looks = h('button', { class: 'canvas-box', type: 'button', 'aria-expanded': 'false', onclick: () => togglePanel() }, svg(ICON_SLIDERS), t('Appearance'));
  const bar = h(
    'div',
    { class: 'canvas-bar' },
    h('span', { class: 'canvas-hint' }),
    looks,
    button(t('Tidy up'), () => {
      savePlaces(null);
      setFocus(null);
      mode = 'all';
      hint();
      arrange();
      refit(true);
      host.focus();
    }),
    h(
      'div',
      { class: 'canvas-box canvas-zoom' },
      h('button', { type: 'button', 'aria-label': t('Zoom out'), onclick: () => zoomAt(camera.z / STEP_ZOOM) }, '−'),
      zoom,
      h('button', { type: 'button', 'aria-label': t('Zoom in'), onclick: () => zoomAt(camera.z * STEP_ZOOM) }, '+'),
      percent,
    ),
    button(t('See all'), () => showAll(), h('span', { class: 'canvas-key' }, 'F')),
  );
  parts = { world: h('div', { class: 'canvas-world' }), panel, zoom, percent, looks, hint: bar.firstElementChild, none: h('div', { class: 'canvas-none', hidden: true }), letter: 0 };
  liquid = new Liquid(surface, scene);
  host.replaceChildren(surface, parts.world, parts.none, panel, bar);
  $('canvas-jumps').children[0].addEventListener('click', () => visit('work'));
  $('canvas-jumps').children[1].addEventListener('click', () => visit('need'));
  listen(host);
  hint();
}

function togglePanel(open = parts.panel.hidden) {
  parts.panel.hidden = !open;
  parts.looks.setAttribute('aria-expanded', String(open));
  if (!open) return;
  drawPanel(parts.panel, paintLook);
  for (const group of parts.panel.querySelectorAll('.segmented')) slideThumb(group);
}

function pointOf(event) {
  const box = $('canvas').getBoundingClientRect();
  const rate = box.width / $('canvas').offsetWidth || 1;
  return { x: (event.clientX - box.left) / rate, y: (event.clientY - box.top) / rate };
}

const itemAt = (target) => {
  const node = target.closest('.canvas-card');
  return node ? [...items.values()].find((item) => item.node === node) || null : null;
};
const folderAt = (target) => {
  const node = target.closest('.canvas-folder');
  return node ? folders.get(node.dataset.folder) || null : null;
};

function onDown(event) {
  if (event.button !== 0 || event.target.closest(HOLD)) return;
  halt();
  const folder = folderAt(event.target);
  const moving = event.target.closest('.canvas-folder-name') ? folder : null;
  press = { at: pointOf(event), from: { x: camera.x, y: camera.y }, item: itemAt(event.target), folder, moving, spot: moving && { x: moving.x, y: moving.y }, moved: false };
  $('canvas').setPointerCapture(event.pointerId);
}

function onMove(event) {
  if (!press) return;
  const at = pointOf(event);
  const [dx, dy] = [at.x - press.at.x, at.y - press.at.y];
  if (!press.moved && Math.hypot(dx, dy) < DRAG_FROM) return;
  press.moved = true;
  mode = 'free';
  $('canvas').classList.add('drag');
  if (press.moving) {
    moveFolder(press.moving, press.spot.x + dx / camera.z, press.spot.y + dy / camera.z);
    return;
  }
  camera.x = press.from.x + dx;
  camera.y = press.from.y + dy;
  draw();
}

function onUp(event) {
  const done = press;
  press = null;
  $('canvas').classList.remove('drag');
  if (!done) return;
  if (done.moved && done.moving) savePlaces(Object.fromEntries(list().map((folder) => [folder.key, [Math.round(folder.x), Math.round(folder.y)]])));
  if (done.moved || event.type !== 'pointerup') return;
  if (done.item && items.has(done.item.key)) approach(done.item);
  else if (done.folder && folders.has(done.folder.key)) enter(done.folder);
  else if (focus || space) {
    setFocus(null);
    hint();
    $('canvas').focus();
  }
}

function onOver(event) {
  const next = event.target.closest('.canvas-card') ? null : folderAt(event.target);
  if (next === over) return;
  if (over) over.node.classList.remove('over');
  if (next) next.node.classList.add('over');
  over = next;
}

function onWheel(event) {
  if (event.target.closest('.canvas-panel') || (event.target.closest('.canvas-live') && !event.ctrlKey)) return;
  event.preventDefault();
  event.stopPropagation();
  const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * LINE_PIXELS : event.deltaY;
  const at = pointOf(event);
  zoomAt(camera.z * Math.exp(-clamp(pixels, -WHEEL_MOST, WHEEL_MOST) * (event.ctrlKey ? WHEEL_FAST : WHEEL_RATE)), at.x, at.y);
}

function onKey(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('.canvas-live, input:not([type="range"])')) return;
  if (event.key === 'Escape' && !parts.panel.hidden) togglePanel(false);
  else if (event.key === 'Escape' || event.key.toLowerCase() === 'f') showAll();
  else return;
  event.preventDefault();
}

function listen(host) {
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);
  host.addEventListener('pointerover', onOver);
  host.addEventListener('wheel', onWheel, { passive: false, capture: true });
  host.addEventListener('keydown', onKey);
  new ResizeObserver(() => {
    if (!host.clientWidth) return;
    const first = room.w === 0;
    room.w = host.clientWidth;
    room.h = host.clientHeight;
    if (first && !savedPlaces()[session]) arrange();
    if (first) drawn = 0;
    refit(false);
  }).observe(host);
}

export function canvasAgents() {
  return [...items.values()]
    .filter((item) => !item.sub && item.agent.id !== live.agent && (!item.read || inView(boxOf(item))))
    .sort((a, b) => a.read - b.read)
    .map((item) => item.agent);
}

export const canvasRows = () => previewRows(AGENT_SIZE.h - HEAD_HEIGHT, canvasLook().letter * LINE_HEIGHT);

export function canvasPreviews(previews) {
  const at = Date.now();
  for (const { agent, lines } of previews) {
    const item = items.get(agentKey(agent));
    if (!item) continue;
    item.read = at;
    item.lines = lines;
    drawBody(item);
  }
}

function nextRead() {
  for (const item of items.values()) {
    if (item.sub || !UI_KINDS.includes(item.agent.kind) || !alive(item.agent)) continue;
    const signature = JSON.stringify([item.agent.state, (item.agent.subagents || []).map((sub) => sub.id)]);
    if (histories.get(item.agent.id)?.signature === signature) continue;
    return () => readHistory(item.agent, signature);
  }
  const waiting = [...items.values()].filter((item) => item.sub && !item.busy && !item.done && item.tick !== parts.tick && inView(boxOf(item)));
  const item = waiting.sort((a, b) => a.read - b.read)[0];
  return item ? () => readSubagent(item) : null;
}

async function readHistory(agent, signature) {
  const before = histories.get(agent.id);
  histories.set(agent.id, { signature, list: before?.list || [] });
  const answer = answerOf(await call({ type: 'subagents', agent: agent.id }), 'subagents');
  if (!answer || !histories.has(agent.id)) return;
  histories.set(agent.id, { signature, list: answer.subagents });
  if (shown) renderCanvas(handlers);
}

async function readSubagent(item) {
  item.busy = true;
  item.tick = parts.tick;
  item.read = Date.now();
  const ended = item.sub.state !== 'working';
  try {
    const page = answerOf(await call({ type: 'subagentChat', agent: item.agent.id, subagent: item.sub.id, from: item.next }), 'subagentChat');
    if (page) {
      item.lines = transcriptLines(item.lines, page);
      item.next = page.next;
      drawBody(item);
    }
    item.done = ended && (!page || !page.items.length);
  } finally {
    item.busy = false;
  }
}

function readMore() {
  while (shown && !document.hidden && reading < READS_AT_ONCE && parts.reads < READS_PER_TICK) {
    const read = nextRead();
    if (!read) return;
    reading += 1;
    parts.reads += 1;
    read()
      .catch(() => {})
      .finally(() => {
        reading -= 1;
        readMore();
      });
  }
}

export function renderCanvas(next) {
  handlers = next;
  if (!parts) build();
  shown = true;
  if (session !== state.session) {
    setFocus(null);
    session = state.session;
    layout = '';
    drawn = 0;
    mode = 'all';
  }
  gather();
  for (const item of items.values()) {
    paint(item);
    if (item.agent.id !== live.agent || item.sub) drawBody(item);
  }
  for (const folder of folders.values()) nameFolder(folder);
  mount();
  renderJumps();
  paintLook();
  const shape = JSON.stringify(list().map((folder) => [folder.key, folder.agents.map((item) => [item.key, item.subs.map((sub) => sub.key)])]));
  if (shape !== layout) {
    layout = shape;
    rearrange();
    hint();
  }
  parts.none.hidden = items.size > 0;
  if (!items.size) place(parts.none, [noMatches('canvas')]);
  keepTerminal();
}

function keepTerminal() {
  if (!focus || focus.sub) return;
  const { agent } = focus;
  if (live.agent === null && alive(agent) && !agent.starting) holdTerminal(focus);
  else if (live.agent === agent.id && alive(agent) && !agent.starting && live.terminal.stale(agent.id)) openTerminal();
  else if (live.agent === agent.id && !alive(agent)) letGo();
}

export function tickCanvas() {
  if (!parts || !shown) return;
  for (const item of items.values()) {
    const time = timeOf(item);
    if (item.time.textContent !== time) item.time.textContent = time;
  }
  parts.tick = (parts.tick || 0) + 1;
  parts.reads = 0;
  readMore();
}
