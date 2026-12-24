import { shortPath } from './agent.js';
import { autonomyText, scheduleEntry } from './bots.js';
import { askModelsOf } from './composer.js';
import { answerOf, problemOf } from './chatfeed.js';
import { stateMark } from './chatview.js';
import { ask, closeMenu, confirm, menuItem, menuShown, openMenu } from './dialogs.js';
import { $, h, place, svg } from './dom.js';
import { flowCanvas } from './flowdraw.js';
import {
  JUDGES,
  KIND_TEXTS,
  MAX_ABOUT,
  MAX_COMMAND,
  MAX_FLOW_NAME,
  MAX_TASK,
  MAX_TIMES,
  MICRO,
  RUN_POLL_MS,
  SAVE_DELAY_MS,
  START,
  WORK_KINDS,
  addBlock,
  answerFlowMessage,
  asks,
  blankDraft,
  blockName,
  blockText,
  brandName,
  briefOf,
  checkText,
  connect,
  deleteFlowMessage,
  disconnect,
  draftFromReady,
  draftOf,
  flowMessage,
  flowsCapable,
  flowsMessage,
  flowsOf,
  freeName,
  gapOf,
  happenedLine,
  inFlowOrder,
  moneyField,
  parseMoney,
  readyFlowsMessage,
  removeBlock,
  runFacts,
  runFlowMessage,
  runStatus,
  running,
  saveMessage,
  stepActive,
  stepLook,
  stopFlowMessage,
  triggerText,
  whoText,
} from './flows.js';
import { pickFolder } from './folders.js';
import { duration, label, shortModel } from './format.js';
import { hubText, language, t } from './i18n.js';
import { ICON_BRANCH, ICON_CHEVRON_DOWN, ICON_CLOSE, ICON_PLAY, ICON_SPLIT, ICON_TERMINAL, ICON_USER, providerIcon } from './icons.js';
import { mascotSvg } from './mascot.js';
import { MAX_EVERY_HOURS, SCHEDULE_KINDS, WEEK_ORDER, scheduleOf, weekdayName } from './routines.js';
import { segmented, toggle } from './settings.js';
import { money } from './spendview.js';
import { currentWhere, findAgent, installedKinds, modelsOf, now, state } from './state.js';
import { toast } from './toast.js';
import { call } from './transport.js';

const DRAFT_KEY = 'octo.flowDraft';
const KINDS = ['claude', 'codex', 'qwen', 'pi', 'opencode', 'kilo', 'antigravity'];
const AUTONOMY = ['folderOnly', 'askBefore', 'fullAccess'];
const BLOCK_ICONS = { test: ICON_TERMINAL, condition: ICON_SPLIT, you: ICON_USER, merge: ICON_BRANCH };
const DRAG_START_PX = 4;
const GRID = 10;
const SHOWN_RUNS = 10;

const root = h('div', { class: 'flows' });
const data = { flows: [], ready: null, bots: [], seen: null, loaded: false, problem: null };
const live = { flow: null, run: null, runs: [], shown: null, timer: 0, busy: false, signature: null };

let page = { mode: 'list' };
let handlers = { redraw: () => {}, shown: () => false, openAgent: () => {}, store: null, remote: () => false };

export function initFlows(given) {
  handlers = { ...handlers, ...given };
}

export const flowsFocused = () => page.mode !== 'list';

const tile = (content, tone = '') => h('span', { class: `flow-tile${tone}` }, content);

function blockIcon(block, size = 18) {
  if (block.kind === 'agent') {
    const icon = providerIcon(block.agent);
    return h('span', { class: 'flow-icon', style: `width:${size}px;height:${size}px` }, icon ? svg(icon) : label(block.agent).charAt(0));
  }
  if (block.kind === 'bot') {
    const bot = data.bots.find((known) => known.id === block.bot);
    return h('span', { class: 'flow-icon', style: `width:${size + 6}px;height:${size + 6}px`, html: mascotSvg(bot || { id: block.bot }, 'idle', size + 6) });
  }
  return h('span', { class: 'flow-icon', style: `width:${size}px;height:${size}px` }, svg(BLOCK_ICONS[block.kind]));
}

function chain(blocks) {
  const shown = blocks.slice(0, 6);
  const parts = shown.flatMap((block, index) => [index ? h('span', { class: 'flow-join' }) : null, tile(blockIcon(block, 16))]);
  if (blocks.length > shown.length) parts.push(h('span', { class: 'flow-join' }), tile(`+${blocks.length - shown.length}`));
  return h('span', { class: 'flow-chain', 'aria-hidden': 'true' }, ...parts);
}

async function refreshList() {
  try {
    const [listed, bots] = await Promise.all([call(flowsMessage()), call({ type: 'bots' }).catch(() => [])]);
    const answer = answerOf(listed, 'flows');
    data.problem = answer ? null : problemOf(listed);
    if (answer) data.flows = answer.flows;
    data.bots = answerOf(bots, 'bots')?.bots || data.bots;
    data.loaded = true;
    if (!data.ready) data.ready = answerOf(await call(readyFlowsMessage()), 'readyFlows')?.flows || [];
  } catch (err) {
    data.problem = String(err);
    data.seen = null;
  }
  if (page.mode === 'list') draw();
  else if (page.mode === 'edit') drawCanvas();
}

export function flowsBody() {
  if (!flowsCapable(state.version, handlers.remote())) {
    place(root, [h('div', { class: 'flows-list' }, h('p', { class: 'flows-intro' }, t('Update Octo on that computer to use flows.')))]);
    return root;
  }
  const seen = JSON.stringify(flowsOf(state.overview));
  if (seen !== data.seen) {
    data.seen = seen;
    refreshList();
  }
  if (!root.childElementCount) draw();
  follow();
  return root;
}

function draw() {
  if (page.mode === 'edit') drawEditor();
  else if (page.mode === 'run') drawRun();
  else drawList();
}

function go(next) {
  settleSave();
  stopFollowing();
  closeMenu();
  page = next;
  live.signature = null;
  root.replaceChildren();
  draw();
  handlers.redraw();
  follow();
}

export function openFlow(id) {
  const summary = flowsOf(state.overview).find((flow) => flow.id === id);
  if (summary && summary.run) go({ mode: 'run', id, run: null, selected: null });
  else edit(id);
}

async function edit(id) {
  const kept = unsaved();
  if (kept && kept.id === id) return go({ mode: 'edit', id, draft: draftOf(kept.draft), selected: null, status: 'waiting' });
  const known = data.flows.find((flow) => flow.id === id);
  const flow = known || answerOf(await call(flowMessage(id)).catch(() => []), 'flow')?.flow;
  if (!flow) return toast(t('That flow no longer exists'), 'warn');
  return go({ mode: 'edit', id, draft: draftOf(flow), selected: draftOf(flow).blocks[0]?.id ?? START, status: 'saved' });
}

const unsaved = () => handlers.store?.json(DRAFT_KEY, null);
const keepUnsaved = (value) => handlers.store?.set(DRAFT_KEY, value ? JSON.stringify(value) : null);

const startFolder = () => (currentWhere() === '~' ? '' : currentWhere());

function begin(draft) {
  draft.name = freeName(draft.name || t('New flow'), data.flows.map((flow) => flow.name));
  go({ mode: 'edit', id: null, draft, selected: draft.blocks[0]?.id ?? START, status: 'waiting' });
  touched();
}

async function beginNew(make) {
  const kept = unsaved();
  if (kept && kept.id === null && !(await confirm({ title: t('Start another flow?'), text: t('The flow you did not finish will be lost.'), action: t('Start another'), danger: true }))) return;
  begin(make());
}

function drawList() {
  const kept = unsaved();
  const cards = data.flows.map(card);
  if (kept && kept.id === null) cards.push(keptCard(kept));
  const nodes = [
    h('div', { class: 'flows-head' }, h('p', { class: 'flows-intro' }, t('You draw the steps. Octo runs them one by one.')), h('button', { class: 'flow-primary', type: 'button', onclick: () => beginNew(() => blankDraft(startFolder())) }, t('New flow'))),
    data.problem ? h('p', { class: 'flows-problem', role: 'alert' }, hubText(data.problem)) : null,
    cards.length ? h('div', { class: 'flows-card' }, ...cards) : data.loaded ? h('p', { class: 'flows-empty' }, t('No flows yet. Start from a ready one below or draw your own.')) : null,
    data.ready?.length ? h('h2', { class: 'flows-ready-title' }, t('Start from a ready one')) : null,
    data.ready?.length ? h('div', { class: 'flows-ready' }, ...data.ready.map((ready) => h('button', { class: 'flow-ready', type: 'button', onclick: () => beginNew(() => draftFromReady({ ...ready, name: hubText(ready.name) }, startFolder())) }, chain(inFlowOrder(ready.plan)), h('strong', null, hubText(ready.name)), h('span', null, hubText(ready.about))))) : null,
  ];
  place(root, [h('div', { class: 'flows-list' }, ...nodes)]);
}

function card(flow) {
  const run = flowsOf(state.overview).find((known) => known.id === flow.id)?.run ?? flow.run;
  const look = runStatus(run, now());
  const action = asks(run) ? [t('Answer'), () => openFlow(flow.id), ' ask'] : running(run) ? [t('Open'), () => openFlow(flow.id), ''] : [t('Run it'), () => askRun(flow.id, flow.name), ''];
  return h(
    'div',
    { class: 'flow-row' },
    h('button', { class: 'flow-open', type: 'button', 'aria-label': t('Open {name}', { name: flow.name }), onclick: () => (running(run) ? openFlow(flow.id) : edit(flow.id)) }, h('span', { class: 'flow-names' }, h('strong', null, flow.name), h('span', null, triggerText(flow))), chain(inFlowOrder(flow))),
    h('button', { class: `flow-status tone-${look.tone}`, type: 'button', disabled: !run, title: run ? t('See the last run') : null, onclick: () => openFlow(flow.id) }, look.text),
    h('button', { class: `flow-action${action[2]}`, type: 'button', onclick: action[1] }, action[0]),
  );
}

function keptCard(kept) {
  const draft = draftOf(kept.draft);
  const reopen = () => go({ mode: 'edit', id: null, draft, selected: null, status: 'waiting' });
  return h(
    'div',
    { class: 'flow-row' },
    h('button', { class: 'flow-open', type: 'button', onclick: reopen }, h('span', { class: 'flow-names' }, h('strong', null, draft.name || t('New flow')), h('span', null, t('Not finished yet'))), chain(inFlowOrder(draft))),
    h('button', { class: 'flow-status tone-muted', type: 'button', onclick: () => { keepUnsaved(null); drawList(); } }, t('Throw away')),
    h('button', { class: 'flow-action', type: 'button', onclick: reopen }, t('Continue')),
  );
}

async function askRun(id, name) {
  const field = h('textarea', { class: 'flow-field', rows: '4', maxlength: String(MAX_ABOUT), placeholder: t('A card, a bug, a goal. The first steps receive this text.'), 'aria-label': t('What is this run about?') });
  const about = await askAbout(name, field);
  if (about === null) return;
  const replies = await call(runFlowMessage(id, about)).catch((err) => [{ type: 'notice', tone: 'warn', text: String(err) }]);
  const problem = problemOf(replies);
  if (problem) return void toast(hubText(problem), 'warn');
  const told = replies.find((reply) => reply.type === 'notice');
  if (told) toast(hubText(told.text), 'info');
  adopt(answerOf(replies, 'flow'));
  go({ mode: 'run', id, run: null, selected: null });
}

function askAbout(name, field) {
  return new Promise((resolve) => {
    const dialog = $('dialog');
    const done = (value) => {
      dialog.removeEventListener('close', cancel);
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const cancel = () => done(null);
    const start = () => done(field.value);
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) start();
    });
    dialog.replaceChildren(
      h('div', { class: 'dialog-body' }, h('span', { class: 'dialog-title' }, t('Run {name}', { name })), h('p', { class: 'dialog-text' }, t('What is this run about? You can leave it empty.')), field),
      h('div', { class: 'dialog-actions' }, h('button', { class: 'button', type: 'button', onclick: cancel }, t('Cancel')), h('button', { class: 'button primary', type: 'button', onclick: start }, t('Run it'))),
    );
    if (!dialog.open) dialog.showModal();
    dialog.addEventListener('close', cancel, { once: true });
    field.focus();
  });
}

function crumbs(name) {
  return h('div', { class: 'flow-crumbs' }, h('button', { type: 'button', onclick: () => go({ mode: 'list' }) }, t('Flows')), h('span', { 'aria-hidden': 'true' }, '/'), h('strong', { title: name }, name));
}

let saving = 0;
let sent = Promise.resolve();

function touched() {
  page.status = 'waiting';
  keepUnsaved({ id: page.id, draft: page.draft });
  clearTimeout(saving);
  saving = setTimeout(save, SAVE_DELAY_MS);
  drawHead();
}

function settleSave() {
  if (!saving) return;
  clearTimeout(saving);
  save();
}

function save() {
  saving = 0;
  const open = page;
  if (open.mode !== 'edit') return;
  if (gapOf(open.draft)) return drawHead();
  sent = sent.then(async () => {
    const stamp = JSON.stringify(open.draft);
    const replies = await call(saveMessage(open.id, open.draft)).catch((err) => [{ type: 'notice', tone: 'warn', text: String(err) }]);
    const flow = answerOf(replies, 'flow')?.flow;
    const problem = flow ? null : problemOf(replies) || t('It could not be saved');
    if (flow) open.id = flow.id;
    const current = JSON.stringify(open.draft) === stamp;
    if (current) {
      open.status = problem ? 'refused' : 'saved';
      open.problem = problem;
      if (flow) keepUnsaved(null);
    } else if (flow && unsaved()) {
      keepUnsaved({ id: open.id, draft: open.draft });
    }
    if (page === open) drawHead();
    else if (problem) toast(hubText(problem), 'warn');
  });
}

function savedText() {
  const gap = gapOf(page.draft);
  if (gap) return h('button', { class: 'flow-saved gap', type: 'button', onclick: () => select(gap.block ?? START, gap.field) }, gap.text);
  if (page.status === 'refused') return h('span', { class: 'flow-saved refused', role: 'alert' }, hubText(page.problem));
  return h('span', { class: 'flow-saved', role: 'status' }, page.status === 'saved' ? t('Saved') : t('Saving…'));
}

const parts = {};

function drawEditor() {
  parts.head = h('header', { class: 'flow-head' });
  parts.canvas = h('div', { class: 'flow-stage' });
  parts.panel = h('aside', { class: 'flow-panel' });
  const bar = h('div', { class: 'flow-bar', role: 'toolbar', 'aria-label': t('Add') }, h('span', null, t('Add')), ...WORK_KINDS.map((kind) => h('button', { type: 'button', onclick: () => add(kind) }, KIND_TEXTS[kind])));
  place(root, [h('div', { class: 'flow-page' }, parts.head, h('div', { class: 'flow-body' }, h('div', { class: 'flow-board' }, bar, parts.canvas), parts.panel))]);
  drawHead();
  drawCanvas();
  drawPanel();
  parts.canvas.scrollLeft = (parts.canvas.scrollWidth - parts.canvas.clientWidth) / 2;
}

function drawHead() {
  if (page.mode !== 'edit' || !parts.head) return;
  const gap = gapOf(page.draft);
  place(parts.head, [
    crumbs(page.draft.name || t('New flow')),
    h('div', { class: 'flow-tools' }, savedText(), h('button', { class: 'flow-primary', type: 'button', disabled: Boolean(gap) || page.status === 'refused', onclick: runEdited }, t('Run it'))),
  ]);
}

async function runEdited() {
  const open = page;
  settleSave();
  await sent;
  if (open.id === null || open.status === 'refused') return;
  askRun(open.id, open.draft.name);
}

function add(kind) {
  const block = addBlock(page.draft, kind, typeof page.selected === 'number' ? page.selected : null);
  touched();
  select(block.id);
}

function select(id, field = null) {
  page.selected = id;
  drawCanvas();
  drawPanel();
  if (field) parts.panel.querySelector(`[data-field="${field}"]`)?.focus();
}

function changed(panel = true) {
  touched();
  drawCanvas();
  if (panel) drawPanel();
}

function drawCanvas() {
  if (page.mode !== 'edit' || !parts.canvas) return;
  const focused = document.activeElement?.closest('.flow-stage') ? page.selected : null;
  const canvas = flowCanvas({ plan: page.draft, start: () => startNode({ 'aria-pressed': String(page.selected === START), onclick: () => select(START) }), block: editNode });
  canvas.addEventListener('pointerdown', drag);
  place(parts.canvas, [canvas]);
  if (focused !== null) canvas.querySelector(`[data-block="${focused}"]`)?.focus({ preventScroll: true });
}

const nodeText = (title, text) => h('span', { class: 'flow-node-text' }, h('strong', null, title), h('span', null, text));

function startNode(props, tone = '') {
  const flow = page.mode === 'edit' ? page.draft : live.flow;
  return h(props.onclick ? 'button' : 'div', { class: `flow-node start${tone}`, type: props.onclick ? 'button' : null, dataset: { block: START }, ...props }, h('span', { class: 'flow-icon', style: 'width:18px;height:18px' }, svg(ICON_PLAY)), nodeText(t('Start'), triggerText(flow)));
}

function editNode(block) {
  return h(
    'button',
    { class: 'flow-node', type: 'button', dataset: { block: String(block.id) }, 'aria-pressed': String(page.selected === block.id), onclick: () => page.selected !== block.id && select(block.id), onkeydown: (event) => nudge(event, block) },
    blockIcon(block),
    nodeText(blockName(block, data.bots), blockText(block)),
    h('span', { class: 'flow-port', title: t('Drag to another block to connect'), 'aria-hidden': 'true' }),
  );
}

function nudge(event, block) {
  if (event.key === 'Delete') {
    event.preventDefault();
    remove(block.id);
    return;
  }
  const steps = { ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] };
  const step = steps[event.key];
  if (!step) return;
  event.preventDefault();
  block.x += step[0];
  block.y += step[1];
  changed(false);
}

function remove(id) {
  removeBlock(page.draft, id);
  page.selected = page.draft.blocks[0]?.id ?? START;
  changed();
}

function drag(event) {
  const node = event.target.closest('.flow-node[data-block]');
  if (event.button !== 0 || !node || node.dataset.block === START) return;
  const block = page.draft.blocks.find((known) => String(known.id) === node.dataset.block);
  if (!block) return;
  const linking = Boolean(event.target.closest('.flow-port'));
  const canvas = event.currentTarget;
  const scale = canvas.getBoundingClientRect().width / canvas.offsetWidth || 1;
  const from = { x: event.clientX, y: event.clientY };
  const spot = { left: node.offsetLeft, top: node.offsetTop, x: block.x, y: block.y };
  let moved = false;
  let target = null;
  const over = (point) => {
    const found = document.elementFromPoint(point.clientX, point.clientY)?.closest('.flow-node[data-block]');
    return found && found !== node && canvas.contains(found) && found.dataset.block !== START ? found : null;
  };
  const move = (point) => {
    const by = { x: (point.clientX - from.x) / scale, y: (point.clientY - from.y) / scale };
    if (!moved && Math.hypot(by.x, by.y) < DRAG_START_PX) return;
    moved = true;
    if (linking) {
      const next = over(point);
      if (next !== target) {
        target?.classList.remove('target');
        next?.classList.add('target');
        target = next;
      }
      canvas.classList.add('linking');
      node.classList.add('source');
      return;
    }
    node.classList.add('dragging');
    node.style.left = `${spot.left + by.x}px`;
    node.style.top = `${spot.top + by.y}px`;
    block.x = Math.round((spot.x + by.x) / GRID) * GRID;
    block.y = Math.round((spot.y + by.y) / GRID) * GRID;
  };
  const end = (cancelled) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', cancel);
    if (!moved) return;
    if (cancelled) {
      block.x = spot.x;
      block.y = spot.y;
      drawCanvas();
      return;
    }
    page.selected = block.id;
    if (linking && target && !connect(page.draft, block.id, Number(target.dataset.block))) toast(t('Those two are already connected'), 'info');
    changed();
  };
  const finish = () => end(false);
  const cancel = () => end(true);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', cancel);
}

function field(title, control, hint = null) {
  return h('div', { class: 'flow-group' }, h('span', { class: 'flow-group-title' }, title), control, hint ? h('span', { class: 'flow-hint' }, hint) : null);
}

function choose(text, options, name, extra = {}) {
  const button = h('button', { class: 'flow-select', type: 'button', 'aria-haspopup': 'menu', 'aria-label': name, ...extra }, h('span', null, text), svg(ICON_CHEVRON_DOWN));
  button.onclick = (event) => {
    event.stopPropagation();
    if (menuShown()) closeMenu();
    else openMenu(button, options().map(([option, act]) => menuItem(option, act)), false);
  };
  return button;
}

function textArea(value, placeholder, name, limit, onInput) {
  return h('textarea', { class: 'flow-field', placeholder, 'aria-label': name, maxlength: String(limit), dataset: { field: 'task' }, oninput: (event) => { onInput(event.target.value); changed(false); } }, value);
}

function drawPanel() {
  if (page.mode !== 'edit' || !parts.panel) return;
  const block = page.draft.blocks.find((known) => known.id === page.selected);
  place(parts.panel, block ? blockPanel(block) : flowPanel());
}

function whereField() {
  const { draft } = page;
  const text = draft.folder ? (draft.separate ? t('{folder}, in a separate folder', { folder: shortPath(draft.folder) }) : shortPath(draft.folder)) : t('Choose a folder');
  const folder = () => pickFolder(draft.folder, (path) => {
    draft.folder = path;
    changed();
  });
  const place = (separate) => () => {
    draft.separate = separate;
    changed();
  };
  return field(t('Where'), choose(text, () => [[t('Choose a folder…'), folder], [t('Work in a separate folder'), place(true)], [t('Work in the folder itself'), place(false)]], t('Where'), { title: draft.folder, dataset: { field: 'folder' } }), t('The same for the whole flow.'));
}

function flowPanel() {
  const { draft } = page;
  const name = h('input', { class: 'flow-input', type: 'text', value: draft.name, maxlength: String(MAX_FLOW_NAME), spellcheck: 'false', 'aria-label': t('Name'), dataset: { field: 'name' }, oninput: (event) => { draft.name = event.target.value; touched(); } });
  const limit = h('input', { class: 'flow-input', type: 'text', inputmode: 'decimal', value: moneyField(draft.spendLimit), 'aria-label': t('Spending limit in dollars'), dataset: { field: 'limit' }, oninput: (event) => { draft.spendLimit = parseMoney(event.target.value) || 0; touched(); } });
  return [
    h('h2', { class: 'flow-panel-title' }, t('The flow')),
    field(t('Name'), name),
    whereField(),
    field(t('Spending limit, in dollars'), limit, t('Each run stops when it spends this much.')),
    field(t('When it runs'), scheduleControl()),
    page.id === null ? null : h('button', { class: 'flow-remove', type: 'button', onclick: deleteFlow }, t('Delete this flow')),
  ].filter(Boolean);
}

async function deleteFlow() {
  const { id, draft } = page;
  if (!(await confirm({ title: t('Delete {name}?', { name: draft.name }), text: t('The flow and the history of its runs go away. Branches it made stay.'), action: t('Delete'), danger: true }))) return;
  clearTimeout(saving);
  saving = 0;
  await sent;
  const problem = await call(deleteFlowMessage(id)).then(problemOf, String);
  if (problem) return void toast(hubText(problem), 'warn');
  keepUnsaved(null);
  data.flows = data.flows.filter((flow) => flow.id !== id);
  go({ mode: 'list' });
}

function scheduleControl() {
  const { draft } = page;
  const texts = { daily: t('Every day'), weekdays: t('Days of the week'), every: t('Every few hours') };
  const set = (entry) => {
    draft.schedules = [scheduleOf(entry), ...draft.schedules.slice(1)];
    changed();
  };
  const first = draft.schedules[0];
  if (!first) return choose(t('When you run it'), () => SCHEDULE_KINDS.map((kind) => [texts[kind], () => set({ kind, time: '09:00', days: [1, 2, 3, 4, 5], hours: '4' })]), t('When it runs'));
  const entry = scheduleEntry(first);
  const pick = choose(texts[entry.kind], () => [[t('When you run it'), () => { draft.schedules = []; changed(); }], ...SCHEDULE_KINDS.map((kind) => [texts[kind], () => set({ ...entry, kind, days: entry.days.length ? entry.days : [1, 2, 3, 4, 5], time: entry.time || '09:00', hours: entry.hours || '4' })])], t('When it runs'));
  const detail = entry.kind === 'every'
    ? h('label', { class: 'flow-inline' }, h('span', null, t('Every')), h('input', { class: 'flow-input short', type: 'number', min: '1', max: String(MAX_EVERY_HOURS), value: String(entry.hours), onchange: (event) => set({ ...entry, hours: event.target.value }) }), h('span', null, t('hours')))
    : h('label', { class: 'flow-inline' }, h('span', null, t('at')), h('input', { class: 'flow-input short', type: 'time', value: entry.time, 'aria-label': t('Time of day'), onchange: (event) => event.target.value && set({ ...entry, time: event.target.value }) }));
  const days = entry.kind === 'weekdays' ? h('div', { class: 'routine-days', role: 'group', 'aria-label': t('Days of the week') }, ...WEEK_ORDER.map((day) => h('button', { class: 'routine-day', type: 'button', 'aria-pressed': String(entry.days.includes(day)), onclick: () => { const left = entry.days.includes(day) ? entry.days.filter((one) => one !== day) : [...entry.days, day]; if (left.length) set({ ...entry, days: left }); } }, weekdayName(day)))) : null;
  const paused = h('div', { class: 'flow-inline spread' }, h('span', null, t('Schedule on')), toggle(!draft.paused, (on) => { draft.paused = !on; changed(); }, t('Schedule on')));
  return h('div', { class: 'flow-stack' }, pick, days, detail, paused);
}

function nameField(block) {
  return field(t('Name'), h('input', { class: 'flow-input', type: 'text', value: block.name, maxlength: String(MAX_FLOW_NAME), placeholder: blockName({ ...block, name: '' }, data.bots), 'aria-label': t('Name'), oninput: (event) => { block.name = event.target.value; changed(false); } }));
}

function judgeField(block) {
  if (block.kind === 'agent' && !JUDGES.includes(block.agent)) return null;
  return h('div', { class: 'flow-inline spread' }, h('span', { class: 'flow-stack tight' }, h('span', null, t('Decides if it passed')), h('span', { class: 'flow-hint' }, t('A reviewer can say no and send the work back.'))), toggle(block.judges, (on) => { block.judges = on; changed(); }, t('Decides if it passed')));
}

const PANELS = {
  agent: (block) => {
    askModelsOf(block.agent);
    const kinds = () => KINDS.filter((kind) => kind === block.agent || installedKinds().includes(kind)).flatMap((kind) => [[brandName(kind), () => become(block, { agent: kind, model: null, judges: block.judges && JUDGES.includes(kind) })], ...(kind === block.agent ? modelsOf(kind).map((model) => [`${brandName(kind)} · ${shortModel(model.id) || model.id}`, () => become(block, { model: model.id })]) : [])]);
    return [
      field(t('Who does it'), choose(whoText(block), kinds, t('Who does it'))),
      whereField(),
      field(t('Permissions'), choose(autonomyText(block.autonomy), () => AUTONOMY.map((level) => [autonomyText(level), () => become(block, { autonomy: level })]), t('Permissions'))),
      field(t('What to do'), textArea(block.task, t('Read the card. Find the cause. Fix it with the smallest change.'), t('What to do'), MAX_TASK, (text) => { block.task = text; })),
      judgeField(block),
    ];
  },
  bot: (block) => {
    const bot = data.bots.find((known) => known.id === block.bot);
    return [
      field(t('Which bot'), choose(bot ? bot.name : t('Choose a bot'), () => (data.bots.length ? data.bots.map((one) => [one.name, () => become(block, { bot: one.id })]) : [[t('You have no bots yet'), () => {}]]), t('Which bot'), { dataset: { field: 'bot' } })),
      field(t('What to do'), textArea(block.task, t('Leave it empty to follow the instructions of the bot.'), t('What to do'), MAX_TASK, (text) => { block.task = text; })),
      judgeField(block),
    ];
  },
  test: (block) => [
    field(t('Command'), h('input', { class: 'flow-input mono', type: 'text', value: block.command, maxlength: String(MAX_COMMAND), spellcheck: 'false', placeholder: 'npm test', 'aria-label': t('Command'), dataset: { field: 'command' }, oninput: (event) => { block.command = event.target.value; changed(false); } }), t('Runs in the folder of the flow. It passes when the command ends without an error.')),
  ],
  condition: (block) => {
    const { check } = block;
    const over = check.when === 'spent' ? h('input', { class: 'flow-input', type: 'text', inputmode: 'decimal', value: moneyField(check.over), 'aria-label': t('Dollars'), oninput: (event) => { const value = parseMoney(event.target.value); if (value) { check.over = value; changed(false); } } }) : null;
    const pick = (next) => () => become(block, { check: next });
    return [
      field(t('Question'), h('div', { class: 'flow-stack' }, choose(checkText(check), () => [[t('If everything passed'), pick({ when: 'passed' })], [t('If something failed'), pick({ when: 'failed' })], [t('If it spent too much'), pick({ when: 'spent', over: MICRO })]], t('Question')), over), t('Yes follows one path. No follows the other.')),
    ];
  },
  you: (block) => [field(t('What to ask you'), textArea(block.question, t('Look at the change and say if it can go on.'), t('What to ask you'), MAX_TASK, (text) => { block.question = text; }), t('Octo tells you here and on the phone, and waits.'))],
  merge: () => [h('p', { class: 'flow-hint' }, t('Joins the work of this flow into the branch the folder is on. If there is a conflict, the flow stops and nothing is lost.'))],
};

function become(block, change) {
  Object.assign(block, change);
  changed();
}

function edgeRow(edge, block) {
  const target = blockName(page.draft.blocks.find((known) => known.id === edge.to), data.bots);
  const times = edge.times ? h('label', { class: 'flow-times' }, h('span', null, t('up to')), h('input', { class: 'flow-input tiny', type: 'number', min: '1', max: String(MAX_TIMES), value: String(edge.times), 'aria-label': t('Times it can go back'), onchange: (event) => { edge.times = Math.min(MAX_TIMES, Math.max(1, Math.round(Number(event.target.value)) || 1)); changed(); } }), h('span', null, '×')) : null;
  return h('div', { class: `flow-edge${edge.times ? ' back' : ''}` }, h('span', { title: target }, edge.times ? t('Back to {name}', { name: target }) : target), times, h('button', { class: 'icon-button', type: 'button', title: t('Disconnect'), 'aria-label': t('Disconnect {name}', { name: target }), onclick: () => { disconnect(page.draft, edge); changed(); } }, svg(ICON_CLOSE)));
}

function wayField(block, on, title) {
  const rows = page.draft.edges.filter((edge) => edge.from === block.id && edge.on === on).map((edge) => edgeRow(edge, block));
  const others = () => page.draft.blocks.filter((other) => other.id !== block.id && !page.draft.edges.some((edge) => edge.from === block.id && edge.to === other.id && edge.on === on));
  const add = choose(rows.length ? t('Connect to another…') : on === 'failed' ? t('Stop the flow') : t('End here'), () => others().map((other) => [blockName(other, data.bots), () => { connect(page.draft, block.id, other.id, on); changed(); }]), title, { disabled: !others().length });
  return field(title, h('div', { class: 'flow-stack' }, ...rows, add));
}

function waysOf(block) {
  if (block.kind === 'condition') return [wayField(block, 'passed', t('If so')), wayField(block, 'failed', t('Otherwise'))];
  return [wayField(block, 'passed', t('Then')), wayField(block, 'failed', block.kind === 'you' ? t('If you say no') : t('If it fails'))];
}

function blockPanel(block) {
  return [
    h('h2', { class: 'flow-panel-title' }, blockName(block, data.bots)),
    ...PANELS[block.kind](block),
    nameField(block),
    ...waysOf(block),
    h('button', { class: 'flow-remove', type: 'button', onclick: () => remove(block.id) }, t('Remove this block')),
  ].filter(Boolean);
}

function adopt(message) {
  if (!message) return;
  live.flow = message.flow;
  live.run = message.run;
  live.runs = message.runs;
  live.shown = message.flow.id;
}

function stopFollowing() {
  clearTimeout(live.timer);
  live.timer = 0;
}

function follow() {
  if (page.mode !== 'run' || live.timer || live.busy) return;
  if (live.shown !== page.id || running(live.run) || (page.run && live.run?.id !== page.run) || newerRun()) pull();
}

const newerRun = () => {
  const known = flowsOf(state.overview).find((flow) => flow.id === page.id)?.run;
  return !page.run && known && known.id !== live.run?.id;
};

async function pull() {
  const open = page;
  live.busy = true;
  const replies = await call(flowMessage(open.id, open.run)).catch(() => []);
  live.busy = false;
  if (page !== open) return follow();
  const answer = answerOf(replies, 'flow');
  if (answer) adopt(answer);
  else if (problemOf(replies)) {
    toast(hubText(problemOf(replies)), 'warn');
    return go({ mode: 'list' });
  }
  drawRun();
  stopFollowing();
  if (running(live.run)) live.timer = setTimeout(tick, RUN_POLL_MS);
}

function tick() {
  live.timer = 0;
  if (page.mode !== 'run' || !running(live.run)) return;
  if (handlers.shown() && !document.hidden) pull();
  else live.timer = setTimeout(tick, RUN_POLL_MS);
}

function drawRun() {
  if (page.mode !== 'run') return;
  const { flow, run, runs } = live;
  if (!flow || flow.id !== page.id || !run) {
    place(root, [h('div', { class: 'flow-page' }, h('header', { class: 'flow-head' }, crumbs(flow?.id === page.id ? flow.name : t('Loading…'))))]);
    return;
  }
  const second = running(run) ? Math.floor(now() / 1000) : 0;
  const signature = JSON.stringify([second, run, runs.map((one) => [one.id, one.state]), page.selected, data.bots.length]);
  if (signature === live.signature && root.childElementCount) return;
  live.signature = signature;
  const scroll = { stage: root.querySelector('.flow-stage'), panel: root.querySelector('.flow-panel') };
  const at = { left: scroll.stage?.scrollLeft || 0, top: scroll.stage?.scrollTop || 0, panel: scroll.panel?.scrollTop || 0 };
  const note = root.querySelector('.flow-answer textarea');
  const typed = note ? { value: note.value, focus: document.activeElement === note, from: note.selectionStart, to: note.selectionEnd } : null;
  const brief = briefOf(run);
  const look = runStatus(brief, now());
  const tools = running(run)
    ? h('button', { class: 'flow-stop', type: 'button', onclick: stop }, t('Stop flow'))
    : h('button', { class: 'flow-primary', type: 'button', onclick: () => askRun(flow.id, flow.name) }, t('Run again'));
  const board = flowCanvas({
    plan: run.plan,
    loops: run.loops,
    start: () => startNode({}, ' done'),
    block: (block) => runNode(block, run.steps.find((step) => step.block === block.id)),
  });
  const past = runs.length > 1 ? choose(runName(brief), () => runs.slice(0, SHOWN_RUNS).map((one) => [`${runName(one)} · ${runStatus(one, now()).text}`, () => go({ mode: 'run', id: flow.id, run: one.id, selected: null })]), t('Earlier runs'), { class: 'flow-select slim' }) : null;
  place(root, [
    h(
      'div',
      { class: 'flow-page' },
      h('header', { class: 'flow-head' }, h('div', { class: 'flow-crumbs' }, ...crumbs(flow.name).childNodes, h('span', { class: `flow-state tone-${look.tone}` }, look.text)), h('div', { class: 'flow-tools' }, past, running(run) ? null : h('button', { class: 'flow-plain', type: 'button', onclick: () => edit(flow.id) }, t('Edit')), tools)),
      h('div', { class: 'flow-info' }, h('strong', { title: run.input }, run.input.split('\n')[0] || t('No description')), run.worktree?.branch ? h('span', { class: 'mono' }, run.worktree.branch) : null, h('span', { class: 'mono' }, runFacts(run, now()))),
      h('div', { class: 'flow-body' }, h('div', { class: 'flow-stage' }, board), h('aside', { class: 'flow-panel' }, ...runPanel(run))),
    ),
  ]);
  const stage = root.querySelector('.flow-stage');
  const panel = root.querySelector('.flow-panel');
  stage.scrollLeft = scroll.stage ? at.left : (stage.scrollWidth - stage.clientWidth) / 2;
  stage.scrollTop = at.top;
  panel.scrollTop = at.panel;
  const next = root.querySelector('.flow-answer textarea');
  if (typed && next) {
    next.value = typed.value;
    if (typed.focus) {
      next.focus({ preventScroll: true });
      next.setSelectionRange(typed.from, typed.to);
    }
  }
}

const runName = (run) => new Date(run.at).toLocaleString(language(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const lookOf = (step, block) => stepLook(step, block, now(), hubText, step?.agent ? findAgent(step.agent)?.state === 'paused' : false);

function runNode(block, step) {
  const look = lookOf(step, block);
  return h(
    'button',
    { class: `flow-node ${look.tone}`, type: 'button', dataset: { block: String(block.id) }, 'aria-pressed': String(page.selected === block.id), onclick: () => { page.selected = page.selected === block.id ? null : block.id; drawRun(); } },
    blockIcon(block),
    nodeText(blockName(block, data.bots), look.text),
    look.tone === 'accent' ? stateMark('working') : null,
  );
}

function runPanel(run) {
  const chosen = run.plan.blocks.find((block) => block.id === page.selected);
  if (chosen) return stepPanel(run, chosen);
  const asking = run.steps.find((step) => step.state === 'waiting' || step.state === 'interrupted');
  const lines = run.log.map((entry) => happenedLine(entry, run, data.bots, hubText));
  return [
    asking && running(run) ? answerCard(run, asking) : null,
    h('h2', { class: 'flow-panel-title' }, t('What happened')),
    h('div', { class: 'flow-log' }, ...lines.map((line) => h('div', null, h('span', null, line.time), h('span', { class: `tone-${line.tone}` }, line.text)))),
    !asking && running(run) && nextIsYou(run) ? h('div', { class: 'flow-yours' }, h('strong', null, t('Then it is up to you')), h('span', null, t('Octo tells you here and on the phone. Nothing is merged without your yes.'))) : null,
    ...run.steps.filter(stepActive).map((step) => openButton(run, step)),
  ].filter(Boolean);
}

const nextIsYou = (run) => run.plan.blocks.some((block) => block.kind === 'you' && run.steps.find((step) => step.block === block.id)?.state === 'pending');

function openButton(run, step) {
  const agent = step.agent ? findAgent(step.agent) : null;
  if (!agent) return null;
  const block = run.plan.blocks.find((known) => known.id === step.block);
  return h('button', { class: 'flow-openagent', type: 'button', onclick: () => handlers.openAgent(agent) }, t('Open {name}', { name: blockName(block, data.bots) }));
}

function answerCard(run, step) {
  const block = run.plan.blocks.find((known) => known.id === step.block);
  const broken = step.state === 'interrupted';
  const note = broken ? null : h('textarea', { class: 'flow-field small', maxlength: '4000', placeholder: t('Say why, if you want'), 'aria-label': t('Say why, if you want') });
  const answer = async (allow) => {
    const replies = await call(answerFlowMessage(run.flow, step.block, allow, note ? note.value : '')).catch((err) => [{ type: 'notice', tone: 'warn', text: String(err) }]);
    const problem = problemOf(replies);
    if (problem) return void toast(hubText(problem), 'warn');
    adopt(answerOf(replies, 'flow'));
    drawRun();
    follow();
  };
  return h(
    'div',
    { class: 'flow-answer', role: 'group' },
    h('strong', null, broken ? t('{name} was interrupted', { name: blockName(block, data.bots) }) : blockName(block, data.bots)),
    h('span', null, broken ? (step.note ? hubText(step.note) : t('Octo closed in the middle of this step. It may have done part of the work.')) : block.question || t('Look at the change and say if it can go on.')),
    note,
    h('div', { class: 'flow-answer-actions' }, h('button', { class: 'flow-yes', type: 'button', onclick: () => answer(true) }, broken ? t('Run this step again') : t('Yes, go on')), h('button', { class: 'flow-no', type: 'button', onclick: () => answer(false) }, broken ? t('Stop the flow') : t('No'))),
  );
}

function stepPanel(run, block) {
  const step = run.steps.find((known) => known.block === block.id);
  const look = lookOf(step, block);
  const spent = (step.earlierCost || 0) + (step.cost || 0) + (step.agents || []).reduce((sum, [, cost]) => sum + cost, 0);
  const took = step.at ? duration(Math.max(0, (step.ended || now()) - step.at)) : null;
  const facts = [
    [t('State'), look.text],
    took && !look.text.includes(took) ? [t('Time'), took] : null,
    step.tries > 1 ? [t('Times it ran'), String(step.tries)] : null,
    spent ? [t('Spent'), money(spent)] : null,
    step.unpriced ? [t('Spent'), t('Part of it has no known price')] : null,
  ].filter(Boolean);
  const about = block.task || block.command || block.question || '';
  const agent = step.agent ? findAgent(step.agent) : null;
  return [
    h('div', { class: 'flow-inline spread' }, h('h2', { class: 'flow-panel-title' }, blockName(block, data.bots)), h('button', { class: 'icon-button', type: 'button', title: t('Close'), 'aria-label': t('Close'), onclick: () => { page.selected = null; drawRun(); } }, svg(ICON_CLOSE))),
    h('dl', { class: 'flow-facts' }, ...facts.flatMap(([name, value]) => [h('dt', null, name), h('dd', null, value)])),
    about ? field(block.kind === 'test' ? t('Command') : t('What to do'), h('p', { class: `flow-quote selectable${block.kind === 'test' ? ' mono' : ''}` }, about)) : null,
    step.said ? field(block.kind === 'test' ? t('Output') : t('What it said'), h('p', { class: `flow-quote selectable${block.kind === 'test' ? ' mono' : ''}` }, step.said)) : null,
    agent ? openButton(run, step) : null,
  ].filter(Boolean);
}

async function stop() {
  if (!(await confirm({ title: t('Stop this flow?'), text: t('The steps that are working now stop. What they already changed stays in the folder.'), action: t('Stop flow'), danger: true }))) return;
  const replies = await call(stopFlowMessage(page.id)).catch((err) => [{ type: 'notice', tone: 'warn', text: String(err) }]);
  const problem = problemOf(replies);
  if (problem) return void toast(hubText(problem), 'warn');
  adopt(answerOf(replies, 'flow'));
  drawRun();
}
