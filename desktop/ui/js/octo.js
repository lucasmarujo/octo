import { $, h, keep, place, storage, svg } from './dom.js';
import { askModelsOf } from './composer.js';
import { ask, closeMenu, confirm, menuShown, openMenu } from './dialogs.js';
import { OCTO_TAB, SPINNER, duration, kindColor, kindMark, label, plural, shortModel } from './format.js';
import { flowsOf, flowsWaiting } from './flows.js';
import { flowsBody, flowsFocused, initFlows, openFlow } from './flowsview.js';
import { hubText, t } from './i18n.js';
import { ICON_CHEVRON_DOWN, ICON_CHEVRON_RIGHT, ICON_CLOSE, ICON_OCTO, ICON_SEARCH, providerIcon } from './icons.js';
import { slideThumb } from './motion.js';
import {
  ACTIVITY_KINDS,
  CHAT_CARDS,
  MODES,
  MODE_NAMES,
  MODE_SHORT,
  MODE_TEXTS,
  OFF_VIEW,
  OVERVIEW_PROJECTS,
  RAIL_HANDLED,
  RAIL_NEEDS,
  activityCounts,
  activityGroups,
  activityMark,
  activityMatches,
  activityPage,
  activityRequest,
  activitySignature,
  activityTag,
  answerMessage,
  byWord,
  canSaveInstructions,
  chatDays,
  chatKeys,
  chatMessage,
  chatSignature,
  chatSuggestions,
  clearChatMessage,
  clockTime,
  deciding,
  decisionMeta,
  decisionProjects,
  decisionSignature,
  detailSignature,
  enabledMessage,
  engineInstalled,
  entryTip,
  engineKinds,
  engineMessage,
  engineModelChoices,
  engineModelName,
  filterProjects,
  fleetCounts,
  handledByOcto,
  installedEngines,
  instructionTabs,
  instructionsFile,
  instructionsRequest,
  instructionsTooLong,
  introEngines,
  mergeActivity,
  modeMessage,
  modelMessage,
  navCounts,
  needsBypassConfirm,
  needsCount,
  needsYou,
  octoView,
  outcomeMark,
  pickDecision,
  projectFilterCounts,
  projectModeMessage,
  projectRow,
  projectRows,
  reportOf,
  rulesOf,
  sameActivityFilter,
  saveInstructionsMessage,
  secondaryChoices,
  shortAge,
  shortDate,
  shownDecisions,
  startChoice,
  suggestionAnswer,
  suggestionText,
  turnOnMessage,
  whyText,
  withRule,
} from './orchestrator.js';
import { segmented, toggle } from './settings.js';
import { agents, findAgent, modelsOf, now, state } from './state.js';
import { toast } from './toast.js';
import { send } from './transport.js';

const VIEW_KEY = 'octo.orchestratorView';
const GLOBAL_FILE = 'OCTO.md';
const INHERIT = 'inherit';
const PAUSED_MARK = '‖';
const INPUT_MAX_HEIGHT = 160;
const TABS = [
  ['overview', t('Overview')],
  ['chat', t('Chat')],
  ['decisions', t('Decisions')],
  ['activity', t('Activity')],
  ['projects', t('Projects')],
  ['flows', t('Flows')],
  ['settings', t('Adjustments')],
];
const MODE_OPTIONS = MODES.map((mode) => [mode, MODE_NAMES[mode]]);
const KIND_NAMES = { allowed: t('Allowed'), denied: t('Denied'), replied: t('Replied'), asked: t('Asked you') };
const GROUP_TITLES = { recent: t('Last 10 minutes'), today: t('Earlier today'), yesterday: t('Yesterday') };
const QUEUE_FILTERS = [
  ['needs', t('Needs you')],
  ['deciding', t('Octo is deciding')],
  ['handled', t('Resolved')],
];
const TABLE_FILTERS = [
  ['all', t('All')],
  ['needs', t('Need you')],
  ['own', t('With their own mode')],
];

const nodes = new Map();
const details = new Map();
const lists = { chat: new Map(), cards: new Map(), needs: new Map(), compact: new Map(), deciding: new Map(), handled: new Map(), projects: new Map(), activity: new Map() };
const choice = { primary: null, mode: null };
const queue = { filter: 'needs', project: null, selected: null };
const table = { query: '', filter: 'all', selected: null, closed: false };
const files = { tab: null, saved: new Map(), drafts: new Map(), asked: new Set() };
const log = { older: [], next: null, loading: false, filter: { kind: null, project: null, search: null }, asked: null, open: new Set() };

let actions = { openAgent: () => {}, openPage: () => {} };
let shownView = octoView(storage.get(VIEW_KEY));
let entered = null;
let seen = null;
let version = 0;

const view = () => state.orchestrator || OFF_VIEW;
const typing = (node) => node.contains(document.activeElement) && document.activeElement.matches('textarea, input[type="text"]');
const caps = (text, tone) => h('span', { class: `caps${tone ? ` ${tone}` : ''}` }, text);
const waited = (at) => h('span', { dataset: { since: String(at) } }, duration(now() - at));
const age = (at, tone) => h('span', { class: `octo-age${tone ? ` ${tone}` : ''}`, dataset: { ago: String(at) } }, shortAge(now() - at));
const spinner = () => h('span', { class: 'glyph t-working', dataset: { spin: '1' } }, SPINNER[state.frame % SPINNER.length]);
const needsText = (count) => (count === 1 ? t('{count} needs you', { count }) : t('{count} need you', { count }));
const arrow = (text, act) => h('button', { class: 'link-button octo-link', type: 'button', onclick: act }, `${text} →`);
const count = (value, tone) => h('span', { class: `octo-count${tone ? ` ${tone}` : ''}` }, String(value));

function block(key, signature, build) {
  const hit = nodes.get(key);
  if (hit && typing(hit.node)) return hit.node;
  return keep(nodes, key, signature, build);
}

function keyed(cache, entries, key, signature, build) {
  const keys = new Set();
  const built = entries.map((entry) => {
    keys.add(key(entry));
    return keep(cache, key(entry), signature(entry), () => build(entry));
  });
  for (const stale of [...cache.keys()]) if (!keys.has(stale)) cache.delete(stale);
  return built;
}

function menuItem(text, checked, act) {
  return h(
    'button',
    {
      class: `menu-item${checked ? ' active' : ''}`,
      type: 'button',
      role: 'menuitem',
      onclick: () => {
        closeMenu();
        act();
      },
    },
    h('span', null, text),
    checked ? h('span', { class: 'check' }, '✓') : null,
  );
}

function toggleMenu(event, items) {
  event.stopPropagation();
  if (menuShown()) closeMenu();
  else openMenu(event.currentTarget, items(), false);
}

function dropdown(text, active, items, extra) {
  return h('button', { class: `octo-dropdown${active ? ' active' : ''}${extra ? ` ${extra}` : ''}`, type: 'button', 'aria-haspopup': 'menu', onclick: (event) => toggleMenu(event, items) }, h('span', null, text), svg(ICON_CHEVRON_DOWN));
}

function filterGroup(options, value, counts, onPick, label) {
  return h(
    'div',
    { class: 'octo-filters', role: 'group', 'aria-label': label },
    options.map(([option, text]) =>
      h(
        'button',
        { class: 'octo-filter', type: 'button', 'aria-pressed': String(option === value), onclick: () => option !== value && onPick(option) },
        h('span', null, text),
        counts[option] === undefined ? null : option === 'needs' && counts[option] ? h('span', { class: 'octo-badge' }, String(counts[option])) : count(counts[option], option === 'needs' && counts[option] ? 't-yellow' : ''),
      ),
    ),
  );
}

function confirmBypass(project) {
  return confirm({
    title: project ? t('Run {project} in Bypass?', { project }) : t('Switch Octo to Bypass?'),
    text: t('Octo will answer every question and allow everything on its own, with no block list and no limits. Nothing waits for you.'),
    action: t('Use Bypass'),
    danger: true,
  });
}

function redraw(...keys) {
  for (const key of keys) nodes.delete(key);
  renderOcto();
}

async function pickMode(mode) {
  if (needsBypassConfirm(mode, view().mode) && !(await confirmBypass(null))) {
    redraw('mode', 'modes');
    return;
  }
  send(modeMessage(mode));
}

async function pickProjectMode(row, mode) {
  if (needsBypassConfirm(mode || view().mode, row.mode) && !(await confirmBypass(row.project))) {
    redraw(`drawer:${row.project}`);
    return;
  }
  send(projectModeMessage(row.project, mode));
}

async function turnOn() {
  const current = view();
  const primary = startChoice(current, choice.primary);
  const mode = choice.mode || current.mode;
  if (!primary) return;
  if (mode === 'bypass' && !(await confirmBypass(null))) return;
  send(turnOnMessage(primary, mode));
}

async function answerMyself(decision) {
  const text = await ask({ title: t('Answer {name}', { name: decision.name }), text: decision.question, action: t('Send'), placeholder: t('Type your answer…') });
  if (text) send(answerMessage(decision.id, 'text', { text }));
}

function openDecisionAgent(decision) {
  actions.openAgent(findAgent(decision.agent));
}

function showDecision(id) {
  queue.filter = 'needs';
  queue.project = null;
  queue.selected = id;
  openOcto('decisions');
}

function selectDecision(id) {
  queue.selected = id;
  renderOcto();
}

function openRules(project) {
  files.tab = project;
  openOcto('settings');
}

export function renderOctoNav() {
  const active = state.active === OCTO_TAB;
  if (!active) entered = null;
  const counts = navCounts(view(), agents());
  const waiting = needsCount(state.orchestrator) + flowsWaiting(state.overview);
  const mode = $('octo-mode');
  const signature = JSON.stringify([active, counts.mode, counts.handled, waiting]);
  if (mode.dataset.signature === signature) return;
  mode.dataset.signature = signature;
  mode.textContent = String(waiting);
  mode.hidden = !waiting;
  const button = $('open-octo');
  button.title = [t('Octo'), counts.mode ? `${MODE_NAMES[counts.mode]} · ${t('{count} decisions today', { count: counts.handled })}` : t('Off')].join('\n');
  button.classList.toggle('off', !counts.mode);
  button.classList.toggle('active', active);
  button.setAttribute('aria-current', String(active));
}

export function showFlow(id) {
  openOcto('flows');
  openFlow(id);
}

export function openOcto(name) {
  shownView = octoView(name);
  storage.set(VIEW_KEY, shownView);
  if (state.active === OCTO_TAB) renderOcto();
  else actions.openPage(OCTO_TAB);
  renderOctoNav();
}

function subtitle(current, counts) {
  if (!current.enabled) return [t('The orchestrator is off')];
  const crowd = { agents: plural(counts.agents, t('agent'), t('agents')), projects: plural(counts.projects, t('project'), t('projects')) };
  const needs = counts.needs ? h('span', { class: 'octo-subtitle-needs' }, needsText(counts.needs)) : null;
  return [t('{agents} across {projects}', crowd), needs ? ' · ' : null, needs];
}

function engineIcon(kind) {
  const icon = providerIcon(kind);
  return h('span', { class: `octo-engine-icon${icon ? '' : ' letter'}`, style: `color:${kindColor(kind)}` }, icon ? svg(icon) : kindMark(kind));
}

function engineChip(current) {
  const primary = current.primary ? label(current.primary) : t('none');
  const name = current.secondary ? `${primary} ${t('then {engine}', { engine: label(current.secondary) })}` : primary;
  return h(
    'button',
    { class: 'octo-engine', type: 'button', title: t('Orchestrator settings'), 'aria-label': `${t('engine')} ${name} · ${t('Orchestrator settings')}`, onclick: () => openOcto('settings') },
    h('span', { class: 'octo-engine-word' }, t('engine')),
    current.primary ? engineIcon(current.primary) : h('span', { class: 'octo-engine-kind t-red' }, t('none')),
    current.secondary ? h('span', { class: 'octo-engine-word' }, t('then')) : null,
    current.secondary ? engineIcon(current.secondary) : null,
  );
}

function modeSwitch(current) {
  const group = segmented(MODE_OPTIONS, current.mode, pickMode, t('Mode'));
  group.classList.add('octo-mode');
  return group;
}

function head(current) {
  const counts = navCounts(current, agents());
  const host = block('head', '', () => h('header', { class: 'octo-head' }));
  const headline = block('headline', JSON.stringify([current.enabled, counts]), () =>
    h(
      'div',
      { class: 'octo-headline' },
      h('span', { class: 'orchestrator-tile octo-head-tile' }, h('span', { class: 'octo-mark' })),
      h('div', { class: 'octo-headline-text' }, h('h1', { class: 'octo-title' }, t('Orchestrator')), h('p', { class: 'octo-subtitle' }, subtitle(current, counts))),
    ),
  );
  if (!current.enabled) {
    place(host, [headline]);
    return host;
  }
  const engine = block('engine', JSON.stringify([current.primary, current.secondary]), () => engineChip(current));
  const mode = block('mode', current.mode, () => modeSwitch(current));
  place(host, [headline, engine, mode]);
  return host;
}

function tabTail(name, current, counts) {
  if (name === 'decisions') return counts.needs ? h('span', { class: 'octo-badge' }, String(counts.needs)) : null;
  if (name === 'activity') return count(current.today.all);
  if (name === 'projects') return count(counts.projects);
  return null;
}

function flowsTail({ count, waiting }) {
  if (waiting) return h('span', { class: 'octo-badge' }, String(waiting));
  return count ? h('span', { class: 'octo-count' }, String(count)) : null;
}

function tabs(current) {
  const counts = navCounts(current, agents());
  const flows = { count: flowsOf(state.overview).length, waiting: flowsWaiting(state.overview) };
  const chosen = current.enabled ? shownView : offView();
  const offered = current.enabled ? TABS : TABS.filter(([name]) => OFF_TABS.includes(name));
  return block('tabs', JSON.stringify([chosen, current.enabled, counts, current.today.all, flows]), () =>
    h(
      'nav',
      { class: 'octo-tabs', role: 'tablist', 'aria-label': t('Orchestrator') },
      offered.map(([name, text]) => h('button', { class: 'octo-tab', type: 'button', role: 'tab', 'aria-selected': String(name === chosen), onclick: () => name !== chosen && openOcto(name) }, h('span', null, text), name === 'flows' ? flowsTail(flows) : tabTail(name, current, counts))),
    ),
  );
}

function problemStrip(current) {
  const strip = block('problem', '', () => h('div', { class: 'octo-problem', role: 'status' }));
  const text = current.enabled && current.problem ? hubText(current.problem) : '';
  strip.hidden = !text;
  if (strip.textContent !== text) strip.textContent = text;
  return strip;
}

function engineChoice(kind, current, primary) {
  const installed = engineInstalled(current, kind);
  return h(
    'button',
    {
      class: 'octo-choice',
      type: 'button',
      disabled: !installed,
      'aria-pressed': String(kind === primary),
      onclick: () => {
        choice.primary = kind;
        renderOcto();
      },
    },
    h('span', { class: 'octo-choice-kind', style: `color:${kindColor(kind)}` }, label(kind)),
    h('span', { class: 'octo-choice-note' }, installed ? t('installed') : t('not installed')),
  );
}

function intro(current) {
  const kinds = engineKinds(current);
  const shown = introEngines(current);
  const primary = startChoice(current, choice.primary);
  const mode = choice.mode || current.mode;
  const pickIntroMode = (picked) => {
    choice.mode = picked;
    renderOcto();
  };
  return block('intro', JSON.stringify([current.engines, primary, mode]), () =>
    h(
      'div',
      { class: 'octo-intro' },
      h(
        'div',
        { class: 'octo-intro-card' },
        h('span', { class: 'octo-ring large' }, svg(ICON_OCTO)),
        h('h2', { class: 'octo-intro-title' }, t('Let Octo answer your agents')),
        h('p', { class: 'octo-intro-text' }, t('Octo watches every agent. When one stops to ask something, Octo reads the question, thinks with an agent you already have and answers it, or leaves it for you with what it would say. You can also ask it about everything that is running.')),
        h('div', { class: 'octo-intro-step' }, caps(t('Engine')), h('div', { class: 'octo-choices' }, shown.map((kind) => engineChoice(kind, current, primary)))),
        installedEngines(current).length ? null : h('p', { class: 'octo-intro-note' }, t('Octo thinks with {engines}. Install one of them and it can be turned on.', { engines: kinds.map(label).join(' / ') })),
        h('div', { class: 'octo-intro-step' }, caps(t('Mode')), segmented(MODE_OPTIONS, mode, pickIntroMode, t('Mode')), h('p', { class: 'octo-intro-mode' }, MODE_TEXTS[mode])),
        h('button', { class: 'button primary octo-intro-start', type: 'button', disabled: !primary, onclick: turnOn }, t('Turn on Octo')),
      ),
    ),
  );
}

function octoTile() {
  return h('span', { class: 'orchestrator-tile octo-msg-tile' }, h('span', { class: 'octo-mark' }));
}

function chatEntry(entry) {
  if (entry.role === 'you') return h('div', { class: 'octo-msg you' }, h('div', { class: 'octo-bubble' }, entry.text));
  return h(
    'div',
    { class: `octo-msg${entry.failed ? ' failed' : ''}` },
    octoTile(),
    h(
      'div',
      { class: 'octo-msg-body' },
      h('div', { class: 'octo-msg-text' }, entry.text),
      entry.actions.length ? h('div', { class: 'octo-msg-actions' }, entry.actions.map((line) => h('span', { class: 'octo-msg-action' }, line))) : null,
    ),
  );
}

function thinkingLine() {
  return h('div', { class: 'octo-msg thinking' }, octoTile(), h('div', { class: 'octo-msg-body' }, h('div', { class: 'octo-thinking' }, spinner(), t('Octo is thinking…'))));
}

function chatEmpty() {
  return h('div', { class: 'octo-msg' }, octoTile(), h('div', { class: 'octo-msg-body' }, h('div', { class: 'octo-msg-text' }, t('Ask me what is going on, or tell me what to do across your projects.'))));
}

function dayLine(day) {
  return h('div', { class: 'octo-day' }, h('span', { class: 'octo-day-text' }, `${day.today ? t('today') : shortDate(day.at)} · ${clockTime(day.at)}`));
}

function wouldAnswer(decision) {
  if (decision.suggestion) {
    return h(
      'div',
      { class: 'octo-would' },
      h('span', { class: 'octo-would-title' }, t('Octo would answer')),
      h('div', { class: 'octo-would-text' }, suggestionText(decision.suggestion)),
      decision.suggestion.reason ? h('div', { class: 'octo-would-reason' }, decision.suggestion.reason) : null,
    );
  }
  return decision.problem ? h('div', { class: 'octo-would failed' }, h('span', { class: 'octo-would-title' }, t('Octo could not judge this')), h('div', { class: 'octo-would-reason' }, hubText(decision.problem))) : null;
}

function cardMeta(decision) {
  const agent = findAgent(decision.agent);
  return [decision.project, agent ? shortModel(agent.model) : ''].filter(Boolean).join(' · ');
}

function decisionCard(decision) {
  return h(
    'div',
    { class: 'octo-card' },
    h(
      'div',
      { class: 'octo-card-head' },
      engineIcon(decision.kind),
      h('span', { class: 'octo-agent' }, decision.name),
      h('span', { class: 'octo-project' }, cardMeta(decision)),
      h('span', { class: 'grow' }),
      h('span', { class: 'octo-card-wait' }, `${t('waiting')} `, h('span', { dataset: { ago: String(decision.since) } }, shortAge(now() - decision.since))),
    ),
    h('div', { class: 'octo-card-question selectable', title: decision.question }, reportOf(decision)),
    wouldAnswer(decision),
    h(
      'div',
      { class: 'octo-card-actions' },
      decision.suggestion ? h('button', { class: 'button waiting', type: 'button', onclick: () => send(answerMessage(decision.id, 'suggestion')) }, t("Send Octo's answer")) : null,
      h('button', { class: 'button', type: 'button', onclick: () => answerMyself(decision) }, t('Answer myself')),
      h('button', { class: 'button', type: 'button', onclick: () => send(answerMessage(decision.id, 'allow')) }, t('Allow it')),
      h('span', { class: 'grow' }),
      h('button', { class: 'octo-quiet', type: 'button', onclick: () => openDecisionAgent(decision) }, t('Open agent')),
    ),
  );
}

function needRow(decision) {
  return h(
    'button',
    { class: 'octo-need', type: 'button', title: decision.question, onclick: () => showDecision(decision.id) },
    engineIcon(decision.kind),
    h('span', { class: 'octo-need-body' }, h('span', { class: 'octo-need-line' }, h('span', { class: 'octo-agent' }, decision.name), h('span', { class: 'octo-project' }, `· ${decision.project}`)), h('span', { class: 'octo-need-question' }, reportOf(decision))),
    decision.tag ? h('span', { class: 'octo-tag' }, decision.tag) : null,
    age(decision.since, 't-yellow'),
  );
}

function handledSummary(current) {
  return h(
    'button',
    { class: 'octo-summary', type: 'button', onclick: () => openOcto('activity') },
    h('span', { class: 'octo-summary-mark' }, '✓'),
    h('span', { class: 'octo-summary-text' }, plural(current.handledToday, t('decision handled today'), t('decisions handled today'))),
    h('span', { class: 'octo-summary-by' }, `${t('{count} by rule', { count: current.today.byRule })} · ${t('{count} by judgment', { count: current.today.byOcto })}`),
    h('span', { class: 'grow' }),
    svg(ICON_CHEVRON_RIGHT),
  );
}

function moreNeeds(count) {
  return h('button', { class: 'link-button octo-more', type: 'button', onclick: () => openOcto('decisions') }, t('{count} more in Decisions', { count }));
}

function paintThread(host, current) {
  if (host.dataset.signature === String(version)) return;
  host.dataset.signature = String(version);
  const keys = chatKeys(current.chat);
  const days = new Map(chatDays(current.chat, now()).map((day) => [day.index, day]));
  const entries = keyed(lists.chat, current.chat.map((entry, index) => ({ entry, key: keys[index] })), (item) => item.key, (item) => chatSignature(item.entry), (item) => chatEntry(item.entry));
  const lines = entries.flatMap((node, index) => (days.has(index) ? [keep(nodes, `chat:day:${days.get(index).at}`, JSON.stringify(days.get(index)), () => dayLine(days.get(index))), node] : [node]));
  const waiting = needsYou(current);
  const cards = keyed(lists.cards, waiting.slice(0, CHAT_CARDS), (decision) => decision.id, decisionSignature, decisionCard);
  const more = waiting.length > CHAT_CARDS ? keep(nodes, 'chat:more', String(waiting.length), () => moreNeeds(waiting.length - CHAT_CARDS)) : null;
  const handled = current.handledToday ? keep(nodes, 'chat:handled', JSON.stringify([current.handledToday, current.today]), () => handledSummary(current)) : null;
  const under = keep(nodes, 'chat:under', '', () => h('div', { class: 'octo-under' }));
  place(under, [...cards, more, handled].filter(Boolean));
  const empty = entries.length || current.thinking ? null : keep(nodes, 'chat:empty', '', chatEmpty);
  const thinking = current.thinking ? keep(nodes, 'chat:thinking', '', thinkingLine) : null;
  place(host.firstElementChild, [empty, ...lines, under.childElementCount ? under : null, thinking].filter(Boolean));
  host.dataset.tail = JSON.stringify([keys[keys.length - 1], current.thinking, cards.length]);
}

function growInput(input) {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, INPUT_MAX_HEIGHT)}px`;
  input.style.overflowY = input.scrollHeight > INPUT_MAX_HEIGHT ? 'auto' : 'hidden';
}

function sendChat(text) {
  const message = chatMessage(view(), text);
  if (!message) return false;
  send(message);
  if (shownView !== 'chat') openOcto('chat');
  return true;
}

function submitChat(event) {
  event.preventDefault();
  const input = event.currentTarget.querySelector('.octo-input');
  if (!sendChat(input.value)) return;
  input.value = '';
  growInput(input);
}

function onChatKey(event) {
  if (event.key !== 'Enter' || event.shiftKey) return;
  event.preventDefault();
  const input = event.currentTarget;
  if (!event.altKey) {
    input.form.requestSubmit();
    return;
  }
  input.setRangeText('\n', input.selectionStart, input.selectionEnd, 'end');
  growInput(input);
}

function chatComposer(placeholder) {
  const input = h('textarea', { class: 'task octo-input', rows: '1', placeholder, spellcheck: 'false', onkeydown: onChatKey, oninput: (event) => growInput(event.currentTarget) });
  return h(
    'form',
    { class: 'composer octo-composer', autocomplete: 'off', onsubmit: submitChat },
    h('div', { class: 'composer-line' }, h('span', { class: 'caret' }), input),
    h(
      'div',
      { class: 'composer-options' },
      h('div', { class: 'octo-suggestions' }),
      h('div', { class: 'grow' }),
      h('button', { class: 'octo-quiet octo-clear', type: 'button', onclick: () => send(clearChatMessage()) }, t('Clear chat')),
      h('button', { class: 'button primary', type: 'submit' }, h('span', null, t('Send')), ' ', h('span', { class: 'mono' }, '↵')),
    ),
  );
}

function paintComposer(form, current, overview) {
  form.querySelector('button[type="submit"]').disabled = current.thinking;
  form.setAttribute('aria-busy', String(current.thinking));
  form.querySelector('.octo-clear').hidden = overview || !current.chat.length;
  const suggestions = chatSuggestions(current, overview);
  const host = form.querySelector('.octo-suggestions');
  const signature = JSON.stringify([suggestions, current.thinking]);
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  host.replaceChildren(...suggestions.map((text) => h('button', { class: 'octo-suggestion', type: 'button', disabled: current.thinking, onclick: () => sendChat(text) }, text)));
}

function chatBody(current) {
  const body = block('body:chat', '', () => h('div', { class: 'octo-body octo-chat' }, h('div', { class: 'octo-thread selectable' }, h('div', { class: 'octo-thread-inner' })), chatComposer(t('Answer Octo…'))));
  paintThread(body.querySelector('.octo-thread'), current);
  paintComposer(body.querySelector('.octo-composer'), current, false);
  return body;
}

function overviewNeeds(current) {
  const waiting = needsYou(current);
  const first = waiting.length ? keyed(lists.cards, [waiting[0]], (decision) => decision.id, decisionSignature, decisionCard) : [];
  const rest = waiting.slice(1, RAIL_NEEDS);
  const compact = rest.length ? keep(nodes, 'overview:compact', '', () => h('div', { class: 'octo-need-list' })) : null;
  if (compact) place(compact, keyed(lists.compact, rest, (decision) => decision.id, decisionSignature, needRow));
  const more = waiting.length > RAIL_NEEDS ? keep(nodes, 'overview:more', String(waiting.length), () => moreNeeds(waiting.length - RAIL_NEEDS)) : null;
  const empty = waiting.length ? null : keep(nodes, 'overview:empty', '', () => h('div', { class: 'octo-empty' }, h('span', { class: 'octo-empty-title' }, t('Nothing needs you')), h('span', null, t('Octo is handling the rest. A question it leaves for you lands here.'))));
  return [...first, compact, more, empty].filter(Boolean);
}

function overviewHeading(current) {
  return h(
    'div',
    { class: 'octo-heading' },
    h('h2', { class: 'octo-heading-title' }, t('Needs you')),
    h('span', { class: 'octo-heading-note' }, t('Octo already answered {count} on its own today', { count: current.handledToday })),
    h('span', { class: 'grow' }),
    arrow(t('Open Decisions'), () => openOcto('decisions')),
  );
}

function stateBar(counts) {
  return h(
    'div',
    { class: 'octo-bar' },
    counts.working ? h('span', { class: 'working', style: `flex-grow:${counts.working}` }) : null,
    counts.needs ? h('span', { class: 'needs', style: `flex-grow:${counts.needs}` }) : null,
    counts.done ? h('span', { class: 'done', style: `flex-grow:${counts.done}` }) : null,
    counts.idle || !counts.total ? h('span', { class: 'idle', style: `flex-grow:${counts.idle || 1}` }) : null,
  );
}

function sideHead(title, tail) {
  return h('div', { class: 'octo-side-head' }, h('span', { class: 'octo-side-title' }, title), tail);
}

function sideFleet(counts) {
  return h(
    'section',
    { class: 'octo-side' },
    sideHead(t('Fleet'), h('span', { class: 'octo-side-count' }, plural(counts.total, t('agent'), t('agents')))),
    stateBar(counts),
    h(
      'div',
      { class: 'octo-fleet-legend' },
      h('span', { class: 't-working' }, t('{count} working', { count: counts.working })),
      h('span', { class: 't-yellow' }, t('{count} waiting', { count: counts.needs })),
      h('span', { class: 't-green' }, t('{count} done', { count: counts.done })),
      h('span', { class: 't-faint' }, t('{count} idle', { count: counts.idle })),
    ),
  );
}

function sideProject(row) {
  return h(
    'button',
    { class: 'octo-side-project', type: 'button', onclick: () => showProject(row.project) },
    h('span', { class: 'octo-side-dot', style: `background:${row.color || 'var(--color-text-faint)'}` }),
    h('span', { class: 'octo-side-name' }, row.project),
    h('span', { class: 'octo-side-agents' }, plural(row.counts.total, t('agent'), t('agents'))),
    h('span', { class: `octo-side-needs${row.needs ? ' t-yellow' : ''}` }, row.needs ? String(row.needs) : '–'),
  );
}

function sideProjects(rows) {
  return h('section', { class: 'octo-side' }, sideHead(t('Projects'), arrow(t('See all {count}', { count: rows.length }), () => openOcto('projects'))), h('div', { class: 'octo-side-list' }, rows.slice(0, OVERVIEW_PROJECTS).map(sideProject)));
}

function sideDone(entry) {
  const mark = outcomeMark(entry);
  return h('div', { class: 'octo-done', title: entryTip(entry) }, h('span', { class: `octo-done-mark ${mark.tone}` }, mark.text), h('span', { class: 'octo-done-text' }, entry.summary, ' ', h('span', { class: 'octo-done-name' }, entry.name)), age(entry.at));
}

function sideHandled(current) {
  const recent = handledByOcto(current).slice(0, RAIL_HANDLED);
  return h(
    'section',
    { class: 'octo-side' },
    sideHead(t('What Octo did'), arrow(t('See activity'), () => openOcto('activity'))),
    recent.length ? h('div', { class: 'octo-done-list' }, recent.map(sideDone)) : h('span', { class: 'octo-side-note' }, t('Nothing handled yet.')),
  );
}

function overviewBody(current) {
  const body = block('body:overview', '', () =>
    h('div', { class: 'octo-body octo-overview' }, h('div', { class: 'octo-overview-main' }, h('div', { class: 'octo-overview-needs' }), chatComposer(t('Ask Octo, or tell it what to do across your projects…'))), h('aside', { class: 'octo-overview-side' })),
  );
  const waiting = needsYou(current);
  place(body.querySelector('.octo-overview-needs'), [keep(nodes, 'overview:heading', String(current.handledToday), () => overviewHeading(current)), ...overviewNeeds(current)]);
  paintComposer(body.querySelector('.octo-composer'), current, true);
  const fleet = fleetCounts(agents());
  const rows = projectRows(agents(), current);
  const shownRows = rows.slice(0, OVERVIEW_PROJECTS).map((row) => [row.project, row.color, row.counts.total, row.needs]);
  place(body.querySelector('.octo-overview-side'), [
    keep(nodes, 'side:fleet', JSON.stringify(fleet), () => sideFleet(fleet)),
    keep(nodes, 'side:projects', JSON.stringify([rows.length, shownRows]), () => sideProjects(rows)),
    keep(nodes, 'side:handled', JSON.stringify([waiting.length, current.handled.slice(0, RAIL_HANDLED).map(activitySignature)]), () => sideHandled(current)),
  ]);
  return body;
}

function queueProjectMenu(current) {
  const pick = (project) => () => {
    queue.project = project;
    renderOcto();
  };
  return [menuItem(t('All projects'), queue.project === null, pick(null)), ...decisionProjects(current).map((project) => menuItem(project, queue.project === project, pick(project)))];
}

function pickQueueFilter(filter) {
  queue.filter = filter;
  renderOcto();
}

function queueBar(current) {
  const counts = { needs: needsYou(current).length, deciding: deciding(current).length, handled: current.handledToday };
  return h('div', { class: 'octo-toolbar' }, filterGroup(QUEUE_FILTERS, queue.filter, counts, pickQueueFilter, t('Decisions')), h('span', { class: 'grow' }), dropdown(queue.project || t('All projects'), Boolean(queue.project), () => queueProjectMenu(view())));
}

function decisionRow(decision) {
  return h(
    'button',
    { class: `octo-decision${decision.id === queue.selected ? ' selected' : ''}`, type: 'button', onclick: () => selectDecision(decision.id) },
    engineIcon(decision.kind),
    h('span', { class: 'octo-decision-body' }, h('span', { class: 'octo-decision-line' }, h('span', { class: 'octo-agent' }, decision.name), h('span', { class: 'octo-project' }, `· ${decision.project}`)), h('span', { class: 'octo-decision-question', title: decision.question }, reportOf(decision))),
    decision.tag ? h('span', { class: 'octo-tag' }, decision.tag) : null,
    age(decision.since, 't-yellow'),
  );
}

function decidingRow(decision) {
  return h(
    'button',
    { class: `octo-line${decision.id === queue.selected ? ' selected' : ''}`, type: 'button', onclick: () => selectDecision(decision.id) },
    h('span', { class: 'octo-line-mark' }, spinner()),
    h('span', { class: 'octo-line-name' }, decision.name),
    h('span', { class: 'octo-line-text' }, decision.question || t('Reading the question…')),
    age(decision.since),
  );
}

function handledLine(entry) {
  const mark = activityMark(entry);
  return h(
    'div',
    { class: 'octo-line', title: entryTip(entry) },
    h('span', { class: `octo-line-mark ${mark.tone}` }, mark.text),
    h('span', { class: 'octo-line-name' }, entry.name),
    h('span', { class: 'octo-line-text' }, entry.summary),
    h('span', { class: 'octo-line-by' }, byWord(entry)),
    age(entry.at),
  );
}

function queueEmpty() {
  return h('div', { class: 'octo-empty' }, h('span', { class: 'octo-empty-title' }, t('Nothing needs you')), h('span', null, t('Octo is handling the rest. A question it leaves for you lands here.')));
}

function sectionLabel(text, size, link) {
  return h('div', { class: 'octo-section-label' }, h('span', { class: 'octo-section-title' }, text), size === null ? null : count(size), h('span', { class: 'grow' }), link ? arrow(t('Open activity'), () => openOcto('activity')) : null);
}

function paintQueue(host, current, shown) {
  const overview = queue.filter === 'needs';
  const bar = keep(nodes, 'queue:bar', JSON.stringify([queue.filter, queue.project, needsYou(current).length, deciding(current).length, current.handledToday]), () => queueBar(current));
  const selected = (decision) => `${decisionSignature(decision)}:${decision.id === queue.selected}`;
  const needs = keyed(lists.needs, shown.needs, (decision) => decision.id, selected, decisionRow);
  const judging = keyed(lists.deciding, shown.deciding, (decision) => decision.id, selected, decidingRow);
  const handled = keyed(lists.handled, shown.handled, (entry) => entry.seq, activitySignature, handledLine);
  const group = (key, rows, kind) => {
    const node = keep(nodes, key, '', () => h('div', { class: `octo-group ${kind}` }));
    place(node, rows);
    return node;
  };
  const empty = overview && !needs.length ? keep(nodes, 'queue:empty', '', queueEmpty) : null;
  const nothing = !overview && !judging.length && !handled.length ? keep(nodes, 'queue:nothing', '', () => h('div', { class: 'octo-empty' }, h('span', null, t('Nothing here right now.')))) : null;
  place(
    host,
    [
      bar,
      empty,
      nothing,
      needs.length ? group('queue:needs', needs, 'cards') : null,
      judging.length ? group('queue:deciding', [keep(nodes, 'queue:deciding-label', String(judging.length), () => sectionLabel(t('Octo is deciding'), judging.length, false)), ...judging], 'lines') : null,
      handled.length ? group('queue:handled', [keep(nodes, 'queue:handled-label', String(overview), () => sectionLabel(overview ? t('Resolved in the last 10 minutes') : t('Resolved'), null, true)), ...handled], 'lines') : null,
    ].filter(Boolean),
  );
}

function ledRow(name, text) {
  return h('div', { class: 'octo-led-row' }, h('span', { class: 'octo-led-label' }, name), h('span', { class: 'octo-led-text' }, text));
}

function detail(decision) {
  const suggestion = decision.suggestion;
  const judged = decision.status === 'needsYou';
  const meta = decisionMeta(decision, findAgent(decision.agent));
  const answer = h('div', { class: 'octo-would-text selectable', hidden: !suggestion }, suggestionText(suggestion));
  const area = h('textarea', { class: 'octo-answer-edit', rows: '4', spellcheck: 'false', placeholder: t('Type your answer…'), hidden: Boolean(suggestion) });
  area.value = suggestion && suggestion.text ? suggestion.text : '';
  const rule = h('input', { class: 'field octo-rule', type: 'text', spellcheck: 'false', disabled: true, placeholder: t('One line Octo will follow next time') });
  const check = h('input', { class: 'octo-check', type: 'checkbox' });
  const edit = h('button', { class: 'button', type: 'button' }, t('Edit'));
  const remember = () => (check.checked ? rule.value : '');
  check.addEventListener('change', () => {
    rule.disabled = !check.checked;
    if (check.checked) rule.focus();
  });
  edit.addEventListener('click', () => {
    const editing = area.hidden;
    area.hidden = !editing;
    answer.hidden = editing;
    edit.textContent = editing ? t('Undo edit') : t('Edit');
    if (editing) area.focus();
  });
  const submit = () => {
    const message = suggestionAnswer(decision, area.hidden ? null : area.value, remember());
    if (message) send(message);
    else toast(t('Write your answer first.'), 'warn');
  };
  return h(
    'div',
    { class: 'octo-detail-body' },
    h(
      'div',
      { class: 'octo-detail-scroll' },
      h(
        'div',
        { class: 'octo-detail-head' },
        h('div', { class: 'octo-detail-title' }, judged ? engineIcon(decision.kind) : spinner(), h('span', { class: 'octo-detail-name' }, decision.name), h('button', { class: 'octo-quiet', type: 'button', onclick: () => openDecisionAgent(decision) }, t('Open agent'))),
        h('div', { class: 'octo-detail-meta' }, `${meta.join(' · ')} · `, h('span', { class: 't-yellow' }, `${t('waiting')} `, h('span', { dataset: { ago: String(decision.since) } }, shortAge(now() - decision.since)))),
      ),
      h(
        'div',
        { class: 'octo-detail-part' },
        caps(t('What led here')),
        h(
          'div',
          { class: 'octo-led' },
          decision.report ? ledRow(t('in short'), decision.report) : null,
          decision.tool ? ledRow(decision.tool.name, decision.tool.detail) : null,
          decision.context.length ? h('pre', { class: 'octo-context selectable' }, decision.context.join('\n')) : h('span', { class: 'octo-side-note' }, t('The screen of the agent was empty.')),
        ),
      ),
      h('div', { class: 'octo-detail-part' }, caps(t('Question')), h('div', { class: 'octo-detail-question selectable' }, decision.question)),
      judged
        ? h(
            'div',
            { class: `octo-would${suggestion ? '' : ' failed'}` },
            h('span', { class: 'octo-would-title' }, suggestion ? t('Octo would answer') : t('Your answer')),
            answer,
            area,
            suggestion && suggestion.keys ? h('div', { class: 'octo-detail-keys' }, t('presses {keys}', { keys: suggestion.keys.join(' ') })) : null,
            suggestion && suggestion.reason ? h('div', { class: 'octo-would-reason' }, suggestion.reason) : null,
            decision.problem ? h('div', { class: 'octo-detail-problem' }, t('Octo could not judge this: {problem}', { problem: hubText(decision.problem) })) : null,
          )
        : h('div', { class: 'octo-would' }, h('span', { class: 'octo-would-title' }, t('Octo is deciding')), area),
    ),
    h(
      'div',
      { class: 'octo-detail-foot' },
      h('label', { class: 'octo-remember' }, check, h('span', null, t('Remember this for'), ' ', h('span', { class: 'octo-remember-project' }, decision.project))),
      rule,
      h(
        'div',
        { class: 'octo-detail-actions' },
        h('button', { class: 'button waiting', type: 'button', onclick: submit }, suggestion ? t("Send Octo's answer") : t('Send my answer')),
        suggestion ? edit : null,
        h('button', { class: 'button', type: 'button', onclick: () => send(answerMessage(decision.id, 'allow', { remember: remember() })) }, t('Allow it')),
        h('button', { class: 'octo-quiet', type: 'button', onclick: () => send(answerMessage(decision.id, 'dismiss')) }, t('Dismiss')),
      ),
    ),
  );
}

function paintDetail(host, decision) {
  host.hidden = !decision;
  for (const id of [...details.keys()]) if (!decision || id !== decision.id) details.delete(id);
  if (!decision) {
    place(host, []);
    return;
  }
  const hit = details.get(decision.id);
  const node = hit && typing(hit.node) ? hit.node : keep(details, decision.id, detailSignature(decision, findAgent(decision.agent)), () => detail(decision));
  place(host, [node]);
}

function decisionsBody(current) {
  const body = block('body:decisions', '', () => h('div', { class: 'octo-body octo-decisions' }, h('div', { class: 'octo-queue' }), h('aside', { class: 'octo-detail', hidden: true })));
  const shown = shownDecisions(current, queue.filter, queue.project, now());
  queue.selected = pickDecision(queue.selected, shown);
  paintQueue(body.querySelector('.octo-queue'), current, shown);
  paintDetail(body.querySelector('.octo-detail'), current.decisions.find((decision) => decision.id === queue.selected) || null);
  return body;
}

function activityTime(entry, group) {
  if (group === 'recent') return age(entry.at, activityMark(entry).tone === 't-yellow' ? 't-yellow' : '');
  return h('span', { class: 'octo-age' }, clockTime(entry.at));
}

function toggleEntry(seq) {
  if (log.open.has(seq)) log.open.delete(seq);
  else log.open.add(seq);
  renderOcto();
}

function entryDetail(entry) {
  return h(
    'div',
    { class: 'octo-entry-detail' },
    h(
      'div',
      { class: 'octo-entry-why selectable' },
      entry.question ? h('span', { class: 'octo-entry-question' }, entry.question) : null,
      entry.report ? h('span', null, entry.report) : null,
      entry.reason ? h('span', { class: 'octo-entry-reason' }, whyText(entry.reason)) : null,
    ),
    h('button', { class: 'link-button', type: 'button', onclick: () => openRules(entry.project || null) }, t('Edit rules')),
    findAgent(entry.agent) ? h('button', { class: 'octo-quiet', type: 'button', onclick: () => actions.openAgent(findAgent(entry.agent)) }, t('Open agent')) : null,
  );
}

function entryRow(entry, group) {
  const mark = activityMark(entry);
  const open = log.open.has(entry.seq);
  return h(
    'div',
    { class: `octo-entry${open ? ' open' : ''}` },
    h(
      'button',
      { class: 'octo-entry-row', type: 'button', 'aria-expanded': String(open), title: entryTip(entry), onclick: () => toggleEntry(entry.seq) },
      h('span', { class: `octo-entry-mark ${mark.tone}` }, mark.text),
      h('span', { class: 'octo-entry-agent' }, engineIcon(entry.kind), h('span', { class: 'octo-agent' }, entry.name)),
      h('span', { class: 'octo-entry-project' }, entry.project),
      h('span', { class: 'octo-entry-text' }, entry.summary || entry.question),
      h('span', { class: 'octo-entry-tag' }, h('span', { class: 'octo-tag' }, activityTag(entry))),
      activityTime(entry, group),
      svg(open ? ICON_CHEVRON_DOWN : ICON_CHEVRON_RIGHT),
    ),
    open ? entryDetail(entry) : null,
  );
}

function groupTitle(key) {
  return GROUP_TITLES[key] || shortDate(Number(key.slice(4)));
}

function pickLogKind(kind) {
  log.filter = { ...log.filter, kind };
  restartLog();
}

function pickLogProject(project) {
  log.filter = { ...log.filter, project };
  restartLog();
}

function logProjectMenu(current) {
  const projects = [...new Set([...decisionProjects(current), ...agents().map((agent) => agent.project)].filter(Boolean))].sort();
  return [menuItem(t('All projects'), log.filter.project === null, () => pickLogProject(null)), ...projects.map((project) => menuItem(project, log.filter.project === project, () => pickLogProject(project)))];
}

function logChips(current) {
  const counts = activityCounts(current);
  const chip = (kind, text, value, tone) => h('button', { class: 'octo-chip', type: 'button', 'aria-pressed': String(log.filter.kind === kind), onclick: () => log.filter.kind !== kind && pickLogKind(kind) }, h('span', null, text), h('span', { class: `octo-chip-count${tone ? ` ${tone}` : ''}` }, String(value)));
  return h('div', { class: 'octo-chips' }, chip(null, t('Everything'), counts.all, ''), ACTIVITY_KINDS.map((kind) => chip(kind, KIND_NAMES[kind], counts[kind], kind === 'asked' && counts[kind] ? 't-yellow' : '')));
}

function activityFrame() {
  const search = h('input', {
    class: 'octo-search-input',
    type: 'text',
    spellcheck: 'false',
    placeholder: t('Search agent or command'),
    'aria-label': t('Search agent or command'),
    oninput: (event) => {
      log.filter = { ...log.filter, search: event.currentTarget.value };
      renderOcto();
    },
    onchange: () => restartLog(),
  });
  search.value = log.filter.search || '';
  return h(
    'div',
    { class: 'octo-body octo-activity' },
    h('div', { class: 'octo-toolbar' }, h('div', { class: 'octo-log-chips' }), h('span', { class: 'grow' }), h('div', { class: 'octo-log-project' }), h('label', { class: 'octo-search' }, svg(ICON_SEARCH), search)),
    h('div', { class: 'octo-log' }),
  );
}

function paintLog(body, current) {
  const entries = mergeActivity(current.handled, log.older).filter((entry) => activityMatches(entry, log.filter));
  const time = now();
  const groups = activityGroups(entries, time);
  const rows = groups.flatMap((group) => [
    keep(nodes, `log:group:${group.key}`, String(group.entries.length), () => h('div', { class: 'octo-log-group' }, h('span', { class: 'octo-log-title' }, groupTitle(group.key)), h('span', { class: 'octo-count' }, plural(group.entries.length, t('action'), t('actions'))))),
    ...group.entries.map((entry) => keep(lists.activity, entry.seq, JSON.stringify([activitySignature(entry), group.key, log.open.has(entry.seq)]), () => entryRow(entry, group.key))),
  ]);
  const empty = entries.length || log.loading ? null : keep(nodes, 'log:empty', '', () => h('div', { class: 'octo-empty' }, h('span', { class: 'octo-empty-title' }, t('Nothing handled yet.')), h('span', null, t('Every question Octo answers, denies or leaves for you is listed here.'))));
  const more = log.next === null ? null : keep(nodes, 'log:more', String(log.loading), () => h('button', { class: 'button octo-older', type: 'button', disabled: log.loading, onclick: loadOlder }, t('Load older')));
  const list = body.querySelector('.octo-log');
  const scrolled = list.scrollTop;
  place(list, [empty, ...rows, more].filter(Boolean));
  list.scrollTop = scrolled;
}

function restartLog() {
  log.older = [];
  log.next = null;
  log.loading = true;
  lists.activity.clear();
  log.asked = log.filter;
  send(activityRequest(null, log.asked));
  renderOcto();
}

function loadOlder() {
  if (log.loading || log.next === null) return;
  log.loading = true;
  send(activityRequest(log.next, log.asked));
  renderOcto();
}

function activityBody(current) {
  const body = block('body:activity', '', activityFrame);
  place(body.querySelector('.octo-log-chips'), [keep(nodes, 'log:chips', JSON.stringify([log.filter.kind, activityCounts(current)]), () => logChips(current))]);
  place(body.querySelector('.octo-log-project'), [keep(nodes, 'log:project', String(log.filter.project), () => dropdown(log.filter.project || t('All projects'), Boolean(log.filter.project), () => logProjectMenu(view())))]);
  paintLog(body, current);
  return body;
}

export function showActivity(message) {
  const page = activityPage(message);
  if (!sameActivityFilter(page.filter, log.asked)) return;
  log.older = mergeActivity(log.older, page.items);
  log.next = page.next;
  log.loading = false;
  if (state.active === OCTO_TAB && shownView === 'activity') renderOcto();
}

function projectModeMenu(row) {
  const current = view();
  return [menuItem(t('Inherit ({mode})', { mode: MODE_NAMES[current.mode] }), row.override === null, () => pickProjectMode(row, null)), ...MODES.map((mode) => menuItem(MODE_NAMES[mode], row.override === mode, () => pickProjectMode(row, mode)))];
}

function showProject(project) {
  table.selected = project;
  table.closed = false;
  openOcto('projects');
}

function selectProject(project) {
  table.selected = project;
  table.closed = false;
  renderOcto();
}

function projectLine(row, selected) {
  return h(
    'div',
    { class: `octo-project-row${selected ? ' selected' : ''}`, role: 'button', tabindex: '0', onclick: () => selectProject(row.project), onkeydown: (event) => event.key === 'Enter' && event.target === event.currentTarget && selectProject(row.project) },
    h('span', { class: 'octo-project-name', title: row.project }, row.project),
    h('span', { class: 'octo-project-agents' }, stateBar(row.counts), h('span', { class: 'octo-project-count' }, String(row.counts.total))),
    h('span', { class: `octo-project-needs${row.needs ? ' t-yellow' : ''}` }, row.needs ? String(row.needs) : '–'),
    h('span', { class: 'octo-project-handled' }, String(row.handled)),
    h(
      'span',
      { class: 'octo-project-mode' },
      h('button', { class: `octo-mode-pill${row.override ? ' own' : ''}`, type: 'button', 'aria-haspopup': 'menu', onclick: (event) => toggleMenu(event, () => projectModeMenu(row)) }, h('span', null, row.override ? MODE_NAMES[row.override] : t('Inherit')), svg(ICON_CHEVRON_DOWN)),
    ),
    row.active ? age(row.active) : h('span', { class: 'octo-age' }, '–'),
  );
}

function pickTableFilter(filter) {
  table.filter = filter;
  renderOcto();
}

function projectsFrame() {
  const search = h('input', {
    class: 'octo-search-input',
    type: 'text',
    spellcheck: 'false',
    placeholder: t('Search project or agent'),
    'aria-label': t('Search project or agent'),
    oninput: (event) => {
      table.query = event.currentTarget.value;
      renderOcto();
    },
  });
  search.value = table.query;
  return h(
    'div',
    { class: 'octo-body octo-projects' },
    h(
      'div',
      { class: 'octo-projects-main' },
      h('div', { class: 'octo-toolbar' }, h('label', { class: 'octo-search wide' }, svg(ICON_SEARCH), search), h('div', { class: 'octo-table-filters' })),
      h(
        'div',
        { class: 'octo-table-card' },
        h('div', { class: 'octo-table-head' }, h('span', { class: 'octo-project-name' }, t('Project')), h('span', { class: 'octo-project-agents' }, t('Agents')), h('span', { class: 'octo-project-needs' }, t('For you')), h('span', { class: 'octo-project-handled' }, t('Decisions')), h('span', { class: 'octo-project-mode' }, t('Mode')), h('span', { class: 'octo-age' }, t('Active'))),
        h('div', { class: 'octo-table' }),
        h('div', { class: 'octo-table-foot' }),
      ),
    ),
    h('aside', { class: 'octo-drawer', hidden: true }),
  );
}

async function addRule(project) {
  const saved = files.saved.get(project);
  if (!saved) return;
  const rule = await ask({ title: t('New rule for {project}', { project }), text: t('One line Octo will follow next time'), action: t('Add'), placeholder: t('Always ask before dropping a table') });
  const latest = files.saved.get(project);
  const text = rule ? withRule(latest.text, rule) : null;
  if (!text) return;
  send(saveInstructionsMessage(project, text));
  files.saved.set(project, { text, path: latest.path });
  files.drafts.delete(project);
  renderOcto();
}

function drawer(row, current) {
  const saved = files.saved.get(row.project);
  const rules = saved ? rulesOf(saved.text) : [];
  const picked = (mode) => pickProjectMode(row, mode === INHERIT ? null : mode);
  const modes = segmented([[INHERIT, t('Inherit')], ...MODE_OPTIONS], row.override || INHERIT, picked, t('Mode of this project'));
  modes.classList.add('octo-drawer-modes');
  return h(
    'div',
    { class: 'octo-drawer-body' },
    h(
      'div',
      { class: 'octo-drawer-head' },
      h('span', { class: 'octo-drawer-title' }, row.project),
      h(
        'button',
        {
          class: 'footer-icon',
          type: 'button',
          'aria-label': t('Close'),
          onclick: () => {
            table.closed = true;
            renderOcto();
          },
        },
        svg(ICON_CLOSE),
      ),
    ),
    h('div', { class: 'octo-drawer-meta' }, `${plural(row.counts.total, t('agent'), t('agents'))} · ${t('{count} decisions today', { count: row.handled })}`, row.needs ? [' · ', h('span', { class: 't-yellow' }, needsText(row.needs))] : null),
    h('div', { class: 'octo-drawer-part' }, h('span', { class: 'octo-section-title' }, t('Mode of this project')), modes, h('p', { class: 'octo-drawer-note' }, `${t('The default is {mode}.', { mode: MODE_NAMES[current.mode] })} ${row.override ? MODE_SHORT[row.override] : t('This project follows it.')}`)),
    h(
      'div',
      { class: 'octo-drawer-part' },
      h('div', { class: 'octo-section-label' }, h('span', { class: 'octo-section-title' }, t('Rules')), count(rules.length), h('span', { class: 'grow' }), h('button', { class: 'link-button octo-link', type: 'button', disabled: !saved, onclick: () => addRule(row.project) }, `+ ${t('New rule')}`)),
      saved ? (rules.length ? h('div', { class: 'octo-rules' }, rules.map((rule) => h('div', { class: 'octo-rule-row' }, rule))) : h('span', { class: 'octo-side-note' }, t('No rules yet. Each answer you ask Octo to remember lands here.'))) : h('span', { class: 'octo-side-note' }, t('Reading the file…')),
      h('button', { class: 'link-button octo-link', type: 'button', onclick: () => openRules(row.project) }, t('Edit the file')),
    ),
  );
}

function projectsBody(current) {
  const body = block('body:projects', '', projectsFrame);
  const rows = projectRows(agents(), current);
  const shown = filterProjects(rows, table.query, table.filter);
  const counts = projectFilterCounts(rows);
  place(body.querySelector('.octo-table-filters'), [keep(nodes, 'projects:filters', JSON.stringify([table.filter, counts]), () => filterGroup(TABLE_FILTERS, table.filter, counts, pickTableFilter, t('Projects')))]);
  const selected = projectRow(rows, table.selected) || (table.closed ? null : shown[0] || null);
  const empty = shown.length ? null : keep(nodes, 'projects:empty', '', () => h('div', { class: 'octo-empty' }, h('span', null, t('No project matches.'))));
  place(body.querySelector('.octo-table'), empty ? [empty] : keyed(lists.projects, shown, (row) => row.project, (row) => JSON.stringify([row, current.mode, selected && selected.project === row.project]), (row) => projectLine(row, selected && selected.project === row.project)));
  const foot = t('{shown} of {total} projects', { shown: shown.length, total: rows.length });
  const footer = body.querySelector('.octo-table-foot');
  if (footer.textContent !== foot) footer.textContent = foot;
  const side = body.querySelector('.octo-drawer');
  side.hidden = !selected;
  if (selected) askInstructions(selected.project);
  const saved = selected ? files.saved.get(selected.project) : null;
  place(side, selected ? [block(`drawer:${selected.project}`, JSON.stringify([selected, current.mode, saved ? saved.text : null]), () => drawer(selected, current))] : []);
  return body;
}

function engineMenu(slot, current) {
  const kinds = slot === 'primary' ? installedEngines(current) : secondaryChoices(current);
  const items = kinds.map((kind) => menuItem(label(kind), current[slot] === kind, () => send(engineMessage(slot, kind))));
  return slot === 'primary' ? items : [menuItem(t('None'), current.secondary === null, () => send(engineMessage(slot, null))), ...items];
}

function modelMenu(slot, current) {
  const chosen = current[`${slot}Model`];
  return engineModelChoices(modelsOf(current[slot]), chosen).map((model) => {
    const item = menuItem(model.name, model.id === chosen, () => send(modelMessage(slot, model.id)));
    item.title = model.description || model.name;
    return item;
  });
}

function modelPick(slot, current) {
  const name = engineModelName(modelsOf(current[slot]), current[`${slot}Model`]);
  const note = slot === 'primary' ? t('your plan') : t('when {engine} hits its limit', { engine: label(current.primary || '') });
  return h(
    'button',
    { class: 'octo-engine-model', type: 'button', 'aria-haspopup': 'menu', 'aria-label': `${t('Model Octo thinks with')}: ${name}`, title: t('Model Octo thinks with'), onclick: (event) => toggleMenu(event, () => modelMenu(slot, view())) },
    h('span', { class: 'octo-engine-model-name' }, name),
    h('span', { class: 'octo-engine-model-note' }, note),
    svg(ICON_CHEVRON_DOWN),
  );
}

function engineCard(slot, current) {
  const kind = current[slot];
  askModelsOf(kind);
  const installed = kind !== null && engineInstalled(current, kind);
  const status = kind === null ? null : h('span', { class: `octo-engine-status ${installed ? 't-green' : 't-red'}` }, installed ? `● ${t('installed')}` : t('not installed'));
  return h(
    'div',
    { class: `octo-engine-card${slot === 'primary' ? ' primary' : ''}` },
    h('div', { class: 'octo-engine-head' }, caps(slot === 'primary' ? t('Primary') : t('Secondary')), status),
    h(
      'button',
      { class: 'octo-engine-pick', type: 'button', 'aria-haspopup': 'menu', title: slot === 'primary' ? t('Thinks first, on the plan you already have.') : t('Takes over when the primary fails.'), onclick: (event) => toggleMenu(event, () => engineMenu(slot, view())) },
      kind === null ? null : engineIcon(kind),
      kind === null ? h('span', { class: 'octo-engine-name t-faint' }, t('None')) : h('span', { class: 'octo-engine-name', style: `color:${kindColor(kind)}` }, label(kind)),
      svg(ICON_CHEVRON_DOWN),
    ),
    kind === null ? h('span', { class: 'octo-engine-note' }, t('Nothing takes over when the primary fails.')) : modelPick(slot, current),
  );
}

function sectionHead(title, text) {
  return h('div', { class: 'octo-settings-heading' }, h('h2', null, title), h('p', null, text));
}

function enginesSection(current) {
  return h('section', { class: 'octo-section' }, sectionHead(t('Engine'), t('Octo thinks with an agent you already have. No extra key needed.')), h('div', { class: 'octo-engines' }, engineCard('primary', current), engineCard('secondary', current)));
}

function radioCard(mode, current) {
  return h(
    'button',
    { class: 'octo-radio', type: 'button', role: 'radio', 'aria-checked': String(mode === current.mode), title: MODE_TEXTS[mode], onclick: () => mode !== current.mode && pickMode(mode) },
    h('span', { class: 'octo-radio-dot' }),
    h('span', { class: 'octo-radio-text' }, h('span', { class: 'octo-radio-title' }, MODE_NAMES[mode]), h('span', { class: 'octo-radio-description' }, MODE_SHORT[mode])),
  );
}

function modesSection(current) {
  return h(
    'section',
    { class: 'octo-section' },
    sectionHead(t('Mode'), t('How far Octo goes on its own. Each project can have its own.')),
    h('div', { class: 'octo-radios', role: 'radiogroup', 'aria-label': t('Default mode') }, MODES.map((mode) => radioCard(mode, current))),
  );
}

function powerSection(current) {
  return h(
    'section',
    { class: 'octo-power' },
    h('div', { class: 'octo-power-text' }, h('span', { class: 'octo-power-title' }, t('Orchestrator on')), h('span', { class: 'octo-power-description' }, t('Off, Octo stops answering and every question from the agents comes to you.'))),
    toggle(current.enabled, (on) => send(enabledMessage(on)), t('Octo orchestrator')),
  );
}

function askInstructions(project) {
  if (files.asked.has(project)) return;
  files.asked.add(project);
  send(instructionsRequest(project));
}

function highlighted(text) {
  return text.split('\n').map((line) => h('div', { class: /^\s*#/.test(line) ? 'octo-md-head' : null }, line || ' '));
}

function paintEditorText(panel) {
  const area = panel.querySelector('.octo-editor');
  const lines = area.value.split('\n').length;
  const gutter = panel.querySelector('.octo-gutter');
  if (gutter.childElementCount !== lines) gutter.replaceChildren(...Array.from({ length: lines }, (_, index) => h('div', null, String(index + 1))));
  panel.querySelector('.octo-highlight').replaceChildren(...highlighted(area.value));
  syncEditorScroll(panel);
}

function syncEditorScroll(panel) {
  const area = panel.querySelector('.octo-editor');
  panel.querySelector('.octo-highlight').scrollTop = area.scrollTop;
  panel.querySelector('.octo-highlight').scrollLeft = area.scrollLeft;
  panel.querySelector('.octo-gutter').scrollTop = area.scrollTop;
}

function paintInstructionsFoot(panel) {
  const area = panel.querySelector('.octo-editor');
  const saved = files.saved.get(files.tab);
  const text = saved ? saved.path : t('Reading the file…');
  const path = panel.querySelector('.octo-editor-path');
  if (path.textContent !== text) path.textContent = text;
  const changed = saved && area.value !== saved.text;
  const status = panel.querySelector('.octo-editor-status');
  status.textContent = !saved ? '' : changed ? t('not saved') : t('saved');
  status.classList.toggle('t-yellow', Boolean(changed));
  const rules = panel.querySelector('.octo-editor-rules');
  const note = `${plural(rulesOf(area.value).length, t('rule'), t('rules'))} · Markdown`;
  if (rules.textContent !== note) rules.textContent = note;
  panel.querySelector('.octo-editor-limit').hidden = !instructionsTooLong(area.value);
  panel.querySelector('.octo-editor-save').disabled = !canSaveInstructions(saved ? saved.text : null, area.value);
}

function showInstructionsTab(panel) {
  const area = panel.querySelector('.octo-editor');
  const saved = files.saved.get(files.tab);
  const draft = files.drafts.get(files.tab);
  area.value = draft === undefined ? (saved ? saved.text : '') : draft;
  area.disabled = !saved;
  area.dataset.shown = JSON.stringify([files.tab, Boolean(saved)]);
  paintEditorText(panel);
  paintInstructionsFoot(panel);
}

function pickInstructionsTab(project) {
  files.tab = project;
  askInstructions(project);
  renderOcto();
}

function saveInstructions(panel) {
  const area = panel.querySelector('.octo-editor');
  const saved = files.saved.get(files.tab);
  if (!canSaveInstructions(saved ? saved.text : null, area.value)) return;
  send(saveInstructionsMessage(files.tab, area.value));
  files.saved.set(files.tab, { text: area.value, path: saved.path });
  files.drafts.delete(files.tab);
  paintInstructionsFoot(panel);
}

function fileMenu(tabs) {
  return tabs.map((project) => menuItem(project === null ? GLOBAL_FILE : project, project === files.tab, () => pickInstructionsTab(project)));
}

function instructionsFrame() {
  const panel = h('aside', { class: 'octo-instructions' });
  const area = h('textarea', {
    class: 'octo-editor',
    spellcheck: 'false',
    wrap: 'off',
    'aria-label': t('Instructions'),
    oninput: () => {
      const saved = files.saved.get(files.tab);
      if (saved && area.value !== saved.text) files.drafts.set(files.tab, area.value);
      else files.drafts.delete(files.tab);
      paintEditorText(panel);
      paintInstructionsFoot(panel);
    },
    onscroll: () => syncEditorScroll(panel),
  });
  panel.append(
    sectionHead(t('Instructions'), t('A Markdown file Octo reads before every decision.')),
    h(
      'div',
      { class: 'octo-editor-box' },
      h('div', { class: 'octo-editor-head' }, h('div', { class: 'octo-file-pick' }), h('span', { class: 'octo-editor-path selectable' }), h('span', { class: 'octo-editor-status' })),
      h('div', { class: 'octo-editor-body' }, h('div', { class: 'octo-gutter', 'aria-hidden': 'true' }), h('div', { class: 'octo-editor-stack' }, h('div', { class: 'octo-highlight', 'aria-hidden': 'true' }), area)),
      h('div', { class: 'octo-editor-foot' }, h('span', { class: 'octo-editor-rules' }), h('span', { class: 'octo-editor-limit', hidden: true }, t('Too long to save: the file holds 64 KiB at most.')), h('span', { class: 'grow' }), h('button', { class: 'button primary octo-editor-save', type: 'button', disabled: true, onclick: () => saveInstructions(panel) }, t('Save'))),
    ),
  );
  return panel;
}

function paintInstructions(panel, current) {
  const tabs = instructionTabs(agents(), current);
  if (!tabs.includes(files.tab)) files.tab = null;
  askInstructions(files.tab);
  const host = panel.querySelector('.octo-file-pick');
  const signature = JSON.stringify([tabs, files.tab]);
  if (host.dataset.signature !== signature) {
    host.dataset.signature = signature;
    host.replaceChildren(dropdown(files.tab === null ? GLOBAL_FILE : files.tab, false, () => fileMenu(tabs), 'octo-file-tab'));
  }
  const area = panel.querySelector('.octo-editor');
  if (area.dataset.shown !== JSON.stringify([files.tab, files.saved.has(files.tab)])) showInstructionsTab(panel);
}

export function showInstructions(message) {
  const file = instructionsFile(message);
  files.saved.set(file.project, { text: file.text, path: file.path });
  if (state.active === OCTO_TAB && shownView === 'projects') renderOcto();
  const panel = nodes.get('settings:instructions');
  if (!panel || file.project !== files.tab) return;
  if (files.drafts.has(file.project)) paintInstructionsFoot(panel.node);
  else showInstructionsTab(panel.node);
}

function settingsBody(current) {
  const body = block('body:settings', '', () =>
    h('div', { class: 'octo-body octo-settings' }, h('div', { class: 'octo-settings-main' }, h('div', { class: 'octo-slot' }), h('div', { class: 'octo-slot' }), h('div', { class: 'octo-slot' })), keep(nodes, 'settings:instructions', '', instructionsFrame)),
  );
  const [power, engines, modes] = body.querySelector('.octo-settings-main').children;
  place(power, [block('power', String(current.enabled), () => powerSection(current))]);
  place(engines, [block('engines', JSON.stringify([current.primary, current.secondary, current.primaryModel, current.secondaryModel, current.engines, modelsOf(current.primary), modelsOf(current.secondary)]), () => enginesSection(current))]);
  place(modes, [block('modes', current.mode, () => modesSection(current))]);
  paintInstructions(body.querySelector('.octo-instructions'), current);
  return body;
}

const BODIES = { overview: overviewBody, chat: chatBody, decisions: decisionsBody, activity: activityBody, projects: projectsBody, flows: flowsBody, settings: settingsBody };
const OFF_TABS = ['overview', 'flows'];
const offView = () => (shownView === 'flows' ? 'flows' : 'overview');

function enter(current) {
  if (!current.enabled) entered = null;
  if (!current.enabled || entered === shownView) return;
  entered = shownView;
  if (shownView === 'activity') {
    log.open.clear();
    restartLog();
  }
  if (shownView === 'settings' || shownView === 'projects') files.asked.clear();
}

export function renderOcto() {
  const host = $('octo-view');
  const current = view();
  if (seen !== current) {
    seen = current;
    version += 1;
  }
  enter(current);
  const flows = shownView === 'flows';
  const body = current.enabled || flows ? BODIES[shownView](current) : intro(current);
  const swapped = host.lastElementChild !== body;
  if (flows && flowsFocused()) {
    place(host, [body]);
    return;
  }
  place(host, [head(current), tabs(current), problemStrip(current), body].filter(Boolean));
  for (const group of host.querySelectorAll('.segmented:not(.sliding)')) slideThumb(group);
  scrollToEnd(host, swapped);
}

function scrollToEnd(host, swapped) {
  const thread = host.querySelector('.octo-thread');
  if (thread && (swapped || thread.dataset.shown !== thread.dataset.tail)) {
    thread.dataset.shown = thread.dataset.tail;
    thread.scrollTop = thread.scrollHeight;
  }
  const context = host.querySelector('.octo-context:not([data-shown])');
  if (context) {
    context.dataset.shown = '1';
    context.scrollTop = context.scrollHeight;
  }
}

export function tickOcto() {
  const time = now();
  const host = $('octo-view');
  for (const node of host.querySelectorAll('[data-since]')) node.textContent = duration(time - Number(node.dataset.since));
  for (const node of host.querySelectorAll('[data-ago]')) node.textContent = shortAge(time - Number(node.dataset.ago));
}

export function initOcto(handlers) {
  actions = handlers;
  initFlows({ redraw: renderOcto, shown: () => state.active === OCTO_TAB && shownView === 'flows', openAgent: (agent) => actions.openAgent(agent), store: handlers.store, remote: () => Boolean(handlers.remote) });
  $('open-octo').addEventListener('click', () => openOcto(state.active === OCTO_TAB ? 'settings' : shownView));
}
