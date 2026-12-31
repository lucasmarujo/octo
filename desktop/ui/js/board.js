import { $, h, keep, place, svg } from './dom.js';
import { merge } from './agent.js';
import { confirm } from './dialogs.js';
import { continuedNotes } from './handoff.js';
import { prFlag } from './prmenu.js';
import { tokenFlag } from './usageview.js';
import { prSignature } from './pr.js';
import { muteFlag, muteSignature, rulesOf } from './mute.js';
import { openAgentMuteMenu } from './mutemenu.js';
import {
  COLUMNS,
  activity,
  agentTip,
  alive,
  cardState,
  changeParts,
  column,
  elapsed,
  glyph,
  idleRunning,
  idleStopped,
  isWorktreeBranch,
  kindColor,
  label,
  nameTone,
  plural,
  subagentLine,
  testMark,
} from './format.js';
import { t } from './i18n.js';
import { ICON_BRANCH, ICON_CHECK, ICON_RING, ICON_STOP, ICON_TERMINAL, ICON_TRASH, ICON_WAITING, providerIcon } from './icons.js';
import { mark, usesKai } from './brand.js';
import { sleeping } from './kai.js';
import { KEEP_DAYS } from './trash.js';
import { glide, motion, reducedMotion, rise, slideThumb } from './motion.js';
import { renderFilterBar, noMatches } from './filterbar.js';
import { queueable, queued } from './queue.js';
import { inSession, now, state, visible } from './state.js';
import { send } from './transport.js';

async function stopAgent(agent) {
  const sure = await confirm({
    title: t('Stop {name}?', { name: agent.name }),
    text: t('The agent process ends. Its card stays here until you remove it.'),
    action: t('Stop'),
    danger: true,
  });
  if (sure) send({ type: 'stop', agent: agent.id });
}

function removeAgent(agent) {
  send({ type: 'remove', agent: agent.id });
}

export function stopOrRemove(agent) {
  return alive(agent) ? stopAgent(agent) : removeAgent(agent);
}

export function tools(agent) {
  const act = (work) => (event) => {
    event.stopPropagation();
    work(agent);
  };
  const button = alive(agent)
    ? h('button', { class: 'icon-button danger', type: 'button', title: t('Stop'), onclick: act(stopAgent) }, svg(ICON_STOP))
    : h('button', { class: 'icon-button danger', type: 'button', title: t('Remove'), onclick: act(removeAgent) }, svg(ICON_TRASH));
  return h('div', { class: 'card-tools', onclick: (event) => event.stopPropagation() }, button);
}

export function agentIcon(agent) {
  const provider = providerIcon(agent.kind);
  const inner = provider ? svg(provider) : agent.kind === 'terminal' ? svg(ICON_TERMINAL) : h('span', { class: 'card-initial' }, label(agent.kind).slice(0, 1).toUpperCase());
  return h('span', { class: 'card-icon', style: `--kind:${kindColor(agent.kind)}` }, inner);
}

export function workingRing() {
  return h('span', { class: 'working-ring', role: 'img', 'aria-label': t('working') }, svg(ICON_RING));
}

export function stateGlyph(agent, className) {
  if (agent.state === 'paused' && !agent.starting) return h('span', { class: `${className} state-glyph t-yellow` }, svg(ICON_WAITING));
  const mark = glyph(agent, state.frame);
  if (mark.spin) return h('span', { class: `${className} state-glyph` }, workingRing());
  return h('span', { class: `${className} state-glyph glyph ${mark.tone}` }, mark.text);
}

function branchNode(agent) {
  const branch = agent.branch || agent.folderBranch;
  if (!branch) return null;
  const worktree = Boolean(agent.branch) && isWorktreeBranch(branch);
  return h('span', { class: `card-branch${worktree ? ' worktree' : ''}`, title: worktree ? `${t('Worktree')} · ${branch}` : branch }, svg(ICON_BRANCH), h('span', { class: 'card-branch-name' }, branch));
}

function cardMeta(agent, doing) {
  const project = agent.project ? h('span', { class: 'card-project-name', style: `--project:${agent.color}` }, agent.project) : null;
  const detail = doing === null ? branchNode(agent) : h('span', { class: 'card-meta-doing' }, project ? `· ${doing}` : doing);
  return project || detail ? h('div', { class: 'card-meta' }, project, detail) : null;
}

function changesNode(agent) {
  const changes = agent.changes;
  if (!changes || !changes.files) return null;
  return h('span', { class: 'card-changes', title: plural(changes.files, t('file'), t('files')) }, h('span', { class: 't-green' }, `+${changes.insertions}`), h('span', { class: 't-red' }, `−${changes.deletions}`));
}

function cardNode(agent, handlers, classes, tone, ...children) {
  return h(
    'article',
    { class: classes, tabindex: '0', title: agent.profile ? agentTip(agent) : null, dataset: { agent: String(agent.id), tone }, onclick: handlers.open ? () => handlers.open(agent) : null, oncontextmenu: (event) => openAgentMuteMenu(event, agent) },
    tools(agent),
    ...children,
  );
}

function cardHead(agent, timeNode) {
  return h('div', { class: 'card-head' }, agentIcon(agent), h('span', { class: `card-name ${nameTone(agent)}` }, agent.name, muteFlag(rulesOf(state.overview), agent, now())), timeNode);
}

function card(agent, handlers) {
  const time = elapsed(agent, now());
  const doing = activity(agent);
  const waiting = agent.state === 'paused' && !agent.starting;
  const { tone } = cardState(agent);
  const parts = changeParts(agent.changes);
  const compact = tone === 'idle' && !parts;
  const classes = ['card', waiting ? 'waiting' : '', agent.state === 'lost' ? 'lost' : '', compact ? 'compact' : ''].filter(Boolean).join(' ');
  const timeNode = h('span', { class: `card-time ${waiting ? 't-yellow' : time ? time.tone : ''}` }, time ? time.text : '');
  if (compact) {
    return cardNode(agent, handlers, classes, tone, cardHead(agent, timeNode), cardMeta(agent, doing.text));
  }
  const act = (work) => (event) => {
    event.stopPropagation();
    work();
  };
  const text = h('div', { class: `card-text ${waiting ? 't-text' : doing.tone}${agent.kind === 'terminal' ? ' mono' : ''}` }, waiting ? agent.activity : doing.text);
  const subagents = (agent.subagents || []).map((sub) => {
    const line = subagentLine(sub, now());
    return h('div', { class: 'card-sub' }, workingRing(), h('span', { class: 'card-sub-role' }, line.role), h('span', { class: 'card-sub-text' }, line.text), h('span', { class: 'card-sub-time' }, line.time));
  });
  const queue = queueable(agent) ? queued(agent) : [];
  const settled = agent.state === 'done' || agent.state === 'idle' || !alive(agent);
  const test = testMark(agent.test);
  const testNode = test && agent.test !== 'passed' ? h('span', { class: test.tone }, test.text) : null;
  const grow = h('span', { class: 'grow' });
  let foot = [changesNode(agent), testNode, grow, tokenFlag(agent)];
  if (waiting && handlers.open) {
    foot = [tokenFlag(agent), grow, h('span', { class: 'kbd' }, 'Alt N'), h('button', { class: 'button waiting card-cta', type: 'button', onclick: act(() => handlers.open(agent)) }, t('Reply'))];
  } else if (parts && settled && handlers.open) {
    foot = [
      changesNode(agent),
      testNode,
      grow,
      h('button', { class: 'button ghost card-cta', type: 'button', onclick: act(() => send({ type: 'diff', agent: agent.id })) }, t('Diff')),
      h('button', { class: 'button primary card-cta', type: 'button', onclick: act(() => merge(agent)) }, t('Review and merge')),
    ];
  }
  const footer = foot.filter(Boolean);
  return cardNode(
    agent,
    handlers,
    classes,
    tone,
    cardHead(agent, timeNode),
    cardMeta(agent, null),
    text,
    prFlag(agent),
    continuedNotes(agent).length ? h('div', { class: 'card-continued' }, continuedNotes(agent).join(' · ')) : null,
    subagents.length ? h('div', { class: 'card-subs' }, subagents) : null,
    queue.length ? h('div', { class: 'card-queue', title: queue.map((item) => item.text).join(' · ') }, t('{count} queued', { count: queue.length })) : null,
    footer.length > 1 ? h('div', { class: 'card-foot' }, footer) : null,
  );
}

function columnHead(def, count) {
  const mark = {
    needs: h('span', { class: 'dot' }),
    working: workingRing(),
    done: h('span', { class: 'column-check' }, svg(ICON_CHECK)),
    idle: h('span', { class: 'dot idle' }),
  }[def.key];
  const actions = def.key === 'idle'
    ? [
        h('button', { class: 'column-action', type: 'button', hidden: true, dataset: { action: 'stop-all' }, onclick: stopIdle }, t('Stop all')),
        h('button', { class: 'column-action warn', type: 'button', hidden: true, dataset: { action: 'remove-all' }, onclick: removeStopped }, t('Remove all')),
      ]
    : null;
  return h('div', { class: 'column-head' }, mark, h('span', { class: 'name' }, def.title), h('span', { class: 'count' }, String(count)), h('span', { class: 'grow' }), actions);
}

async function stopIdle() {
  const targets = idleRunning(visible());
  if (!targets.length) return;
  const sure = await confirm({
    title: t('Stop {agents}?', { agents: plural(targets.length, t('idle agent'), t('idle agents')) }),
    text: t('Their processes end. The cards stay in Idle until you remove them.'),
    action: t('Stop all'),
    danger: true,
  });
  if (!sure) return;
  for (const agent of targets) send({ type: 'stop', agent: agent.id });
}

async function removeStopped() {
  const targets = idleStopped(visible());
  if (!targets.length) return;
  const sure = await confirm({
    title: t('Remove {agents}?', { agents: plural(targets.length, t('stopped agent'), t('stopped agents')) }),
    text: t('They move to the trash for {days} days, with their worktrees and history.', { days: KEEP_DAYS }),
    action: t('Remove all'),
    danger: true,
  });
  if (!sure) return;
  for (const agent of targets) send({ type: 'remove', agent: agent.id });
}

function empty(session) {
  return h(
    'div',
    { class: 'empty' },
    usesKai() ? sleeping() : mark('octo-mark-empty'),
    h('span', { class: 'empty-title' }, t('No agents in {session} yet', { session })),
    h('span', null, t('Write a task below and press enter: the agent starts already working on it.')),
  );
}

const cards = new Map();
const columns = new Map();
let shownLayout = '';
let shownSession = null;

function cardPlaces(board) {
  const places = new Map();
  for (const node of board.querySelectorAll('.card[data-agent]')) {
    const box = node.getBoundingClientRect();
    if (box.width) places.set(node.dataset.agent, { box, column: node.closest('.column').dataset.column });
  }
  return places;
}

function settleCards(board, before) {
  const options = motion('--motion-slow');
  for (const node of board.querySelectorAll('.card[data-agent]')) {
    const was = before.get(node.dataset.agent);
    if (!was || was.column !== node.closest('.column').dataset.column) rise(node, options);
    else glide(node, was.box, options);
  }
}

function cardSignature(agent, handlers) {
  return JSON.stringify([agent.name, agent.kind, agent.state, agent.starting, agent.activity, agent.project, agent.color, agent.branch, agent.folderBranch, agent.exit, agent.changes, agent.test, agent.subagents, agent.queue, agent.continuedIn, agent.continuedFrom, prSignature(agent), agent.tokens, Boolean(handlers.open), muteSignature(rulesOf(state.overview), agent, now())]);
}

export function renderBoard(handlers) {
  const board = $('board');
  const list = visible();
  if (!list.length) {
    const unmatched = inSession().length > 0;
    const signature = unmatched ? 'no-match' : `empty:${state.session}:${usesKai()}`;
    if (board.dataset.signature !== signature) {
      board.replaceChildren(unmatched ? noMatches('board') : empty(state.session));
      board.dataset.signature = signature;
    }
    cards.clear();
    shownLayout = '';
    return;
  }
  const layout = JSON.stringify(COLUMNS.map((def) => list.filter((agent) => column(agent) === def.key).map((agent) => agent.id)));
  const moved = shownLayout !== '' && layout !== shownLayout && shownSession === state.session && !reducedMotion();
  const before = moved ? cardPlaces(board) : null;
  const sections = COLUMNS.map((def) => {
    const members = list.filter((agent) => column(agent) === def.key);
    const nodes = members.length
      ? members.map((agent) => keep(cards, agent.id, cardSignature(agent, handlers), () => card(agent, handlers)))
      : [keep(columns, `empty:${def.key}`, '', () => h('div', { class: 'column-empty' }, def.empty))];
    const section = keep(columns, def.key, '', () =>
      h('section', { class: 'column', dataset: { column: def.key } }, columnHead(def, 0), h('div', { class: 'column-body' })),
    );
    section.querySelector('.count').textContent = String(members.length);
    const stopAll = section.querySelector('[data-action="stop-all"]');
    if (stopAll) stopAll.hidden = idleRunning(members).length === 0;
    const removeAll = section.querySelector('[data-action="remove-all"]');
    if (removeAll) removeAll.hidden = idleStopped(members).length === 0;
    place(section.querySelector('.column-body'), nodes);
    return section;
  });
  place(board, sections);
  board.dataset.signature = 'columns';
  if (before && before.size) settleCards(board, before);
  shownLayout = layout;
  shownSession = state.session;
  const ids = new Set(list.map((agent) => agent.id));
  for (const id of cards.keys()) if (!ids.has(id)) cards.delete(id);
}

export function renderHead() {
  const list = inSession();
  const projects = new Set(list.map((agent) => agent.project)).size;
  const waiting = list.filter((agent) => agent.state === 'paused' && !agent.starting).length;
  const lost = list.filter((agent) => agent.state === 'lost' && !agent.left).length;
  $('session-title').textContent = state.session || '';
  const summary = $('session-summary');
  const across = { agents: plural(list.length, t('agent'), t('agents')), projects: plural(projects, t('project'), t('projects')) };
  const parts = [list.length ? t('{agents} across {projects}', across) : t('No agents yet')];
  if (waiting) parts.push(h('span', { class: 't-yellow' }, ` · ${waiting === 1 ? t('{count} needs you', { count: waiting }) : t('{count} need you', { count: waiting })}`));
  summary.replaceChildren(...parts);
  const recover = $('recover');
  recover.hidden = lost === 0;
  recover.textContent = t('Recover {agents}', { agents: plural(lost, t('interrupted agent'), t('interrupted agents')) });
  renderFilterBar();
  for (const button of $('views').children) button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
  $('grid-size').hidden = state.view !== 'grid' || list.length === 0;
  $('canvas-jumps').hidden = state.view !== 'canvas' || list.length === 0;
  for (const button of $('grid-size').children) button.setAttribute('aria-pressed', String(button.dataset.size === state.gridSize));
  slideThumb($('views'));
  slideThumb($('grid-size'));
}

export function tickBoard() {
  const byId = new Map(visible().map((agent) => [String(agent.id), agent]));
  for (const node of $('board').querySelectorAll('[data-agent]')) {
    const agent = byId.get(node.dataset.agent);
    if (!agent) continue;
    const time = elapsed(agent, now());
    node.querySelector('.card-time').textContent = time ? time.text : '';
  }
}

