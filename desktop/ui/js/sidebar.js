import { rename } from './agent.js';
import { stopOrRemove } from './board.js';
import { approveBotMessage, denyBotMessage } from './bots.js';
import { botsList, openBot, refreshBots } from './botsview.js';
import { deleteSession, renameSession } from './commands.js';
import { $, floating, h, keep, place, storage, svg } from './dom.js';
import { ask, closeMenu, confirm, menuSep, openMenu, openSideMenu, sideItem } from './dialogs.js';
import { chooseView } from './filterbar.js';
import { handoffItems } from './handoffmenu.js';
import { prItems } from './prmenu.js';
import { renderFind } from './searchview.js';
import { agentMuteItems } from './mutemenu.js';
import { DETAILS_DEFAULT, DETAILS_MAX, DETAILS_MIN, SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN, SPINNER, USAGE_WARN, WEEKLY_USAGE, agentMeta, agentTip, alive, detailsWidth, duration, flyoutPlace, idleStopped, kindColor, kindMark, label, plural, resetMoment, sessionTally, shortAge, sidebarWidth, usageColor, usageOrder } from './format.js';
import { language, t } from './i18n.js';
import { mascotSvg } from './mascot.js';
import { ICON_BOOKMARK, ICON_CHEVRON_DOWN, ICON_CHEVRON_RIGHT, ICON_DETAILS_COLLAPSE, ICON_DETAILS_EXPAND, ICON_SIDEBAR_COLLAPSE, ICON_SIDEBAR_EXPAND, ICON_TRASH, providerIcon } from './icons.js';
import { hideTip, motionMs } from './motion.js';
import { answerMessage, needsQueue } from './orchestrator.js';
import { agents, currentView, currentViews, inSession, now, sessionAgents, state, toggleExpanded, toggleUsage } from './state.js';
import { send } from './transport.js';
import { ringTip, usageRing } from './usageview.js';
import { openViewMenu } from './viewmenu.js';
import { viewCounts } from './views.js';
import { openTrash } from './trashview.js';
import { KEEP_DAYS, trashCount } from './trash.js';

const WIDTH_KEY = 'octo.sidebar';
const DETAILS_WIDTH_KEY = 'octo.details';
const SIDEBAR_COLLAPSED_KEY = 'octo.sidebarCollapsed';
const DETAILS_COLLAPSED_KEY = 'octo.detailsCollapsed';
const WIDTH_STEP = 16;
const DETAILS_HANDLE_GAP = 8;
const FLYOUT_CLOSE_MS = 160;

let flyoutOpen = null;
let flyoutTimer = 0;

const needsYou = (agent) => agent.state === 'paused' && !agent.starting;
const agentSignature = (agent) => [agent.id, agent.name, agent.state, agent.starting, agent.kind, agent.model, (agent.subagents || []).map((sub) => [sub.role, sub.description, sub.startedAt])];

function tickResets(host) {
  for (const node of host.querySelectorAll('[data-resets]')) {
    node.textContent = t('resets in {time}', { time: duration(Number(node.dataset.resets) - now()) });
  }
  for (const node of host.querySelectorAll('[data-moment]')) {
    const window = { label: WEEKLY_USAGE, resetsAt: Number(node.dataset.moment) };
    node.textContent = t('on {moment}', { moment: resetMoment(window, now(), Date.now(), language()) });
  }
}

function closeFlyout() {
  clearTimeout(flyoutTimer);
  flyoutOpen = null;
  $('flyout').hidden = true;
}

function closeFlyoutSoon() {
  clearTimeout(flyoutTimer);
  flyoutTimer = setTimeout(closeFlyout, FLYOUT_CLOSE_MS);
}

function paintFlyout() {
  if (!flyoutOpen) return;
  const { anchor, read } = flyoutOpen;
  const content = anchor.offsetWidth ? read() : null;
  if (!content) {
    closeFlyout();
    return;
  }
  const host = $('flyout');
  if (flyoutOpen.signature !== content.signature) {
    flyoutOpen.signature = content.signature;
    host.replaceChildren(...content.build());
  }
  host.hidden = false;
  tickResets(host);
  const edge = { right: anchor.closest('.sidebar').getBoundingClientRect().right, top: anchor.getBoundingClientRect().top };
  const frame = floating(host);
  const spot = flyoutPlace(edge, frame, frame.view);
  frame.moveTo(spot.left, spot.top);
}

function openFlyout(anchor, read) {
  clearTimeout(flyoutTimer);
  hideTip();
  flyoutOpen = { anchor, read, signature: null };
  paintFlyout();
}

function hoverFlyout(anchor, read) {
  anchor.addEventListener('pointerenter', () => openFlyout(anchor, read));
  anchor.addEventListener('pointerleave', closeFlyoutSoon);
  anchor.addEventListener('focus', () => {
    if (anchor.matches(':focus-visible')) openFlyout(anchor, read);
  });
  anchor.addEventListener('blur', () => {
    if (!anchor.matches(':hover')) closeFlyoutSoon();
  });
  return anchor;
}

export function initFlyout() {
  const host = $('flyout');
  host.addEventListener('pointerenter', () => clearTimeout(flyoutTimer));
  host.addEventListener('pointerleave', closeFlyoutSoon);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeFlyout();
  });
  window.addEventListener('blur', closeFlyout);
}

function summaryIcon(kind) {
  const icon = providerIcon(kind);
  return h('span', { class: 'summary-icon' }, icon ? svg(icon) : h('span', { class: 'summary-mark', style: `color:${kindColor(kind)}` }, kindMark(kind)));
}

const sessionColor = (list) => (list.length && list[0].color ? list[0].color : 'var(--color-text-faint)');

const SPINNER_SPOKES = 12;

function workingSpinner() {
  const spokes = Array.from({ length: SPINNER_SPOKES }, (_, index) => {
    const angle = (index * 360) / SPINNER_SPOKES;
    const opacity = (0.25 + (0.75 * index) / (SPINNER_SPOKES - 1)).toFixed(2);
    return h('i', { style: `transform: rotate(${angle}deg); opacity: ${opacity}` });
  });
  return h('span', { class: 'agent-spinner', role: 'img', 'aria-label': t('working') }, ...spokes);
}

function summaryLine(agent, onOpen) {
  const meta = agentMeta(agent, now());
  const classes = ['summary', meta.quiet ? 'quiet' : '', state.active === agent.id ? 'active' : ''].filter(Boolean);
  return h(
    'div',
    {
      class: classes.join(' '),
      dataset: { agent: String(agent.id) },
      title: agentTip(agent),
      onclick: () => onOpen(agent),
      oncontextmenu: (event) => agentMenu(event, agent),
    },
    h('span', { class: 'summary-dot' }, meta.spin ? workingSpinner() : h('span', { class: `agent-dot ${meta.dot}` })),
    summaryIcon(agent.kind),
    h('span', { class: 'summary-text' }, agent.name),
    h('span', { class: `summary-meta ${meta.tone}`, dataset: meta.since ? { since: String(meta.since) } : {} }, meta.text),
  );
}

function subagentSummary(sub, agent, onOpen) {
  return h(
    'div',
    { class: 'summary sub', title: [sub.role, sub.description].filter(Boolean).join('\n'), onclick: () => onOpen(agent) },
    h('span', { class: 'summary-role' }, sub.role),
    sub.description ? h('span', { class: 'summary-detail' }, sub.description) : null,
  );
}

function agentLines(agent, onOpen) {
  const subs = agent.subagents || [];
  return [summaryLine(agent, onOpen), subs.length ? h('div', { class: 'summary-subs' }, subs.map((sub) => subagentSummary(sub, agent, onOpen))) : null].filter(Boolean);
}

function menuItem(text, act) {
  return h(
    'button',
    {
      class: 'menu-item',
      type: 'button',
      role: 'menuitem',
      onclick: () => {
        closeMenu();
        act();
      },
    },
    h('span', null, text),
  );
}

function newAgentHere(name, onSelect) {
  onSelect(name);
  $('task').focus();
}

function copyPath(name) {
  const dir = state.overview && state.overview.dirs ? state.overview.dirs[name] : null;
  if (dir) navigator.clipboard.writeText(dir).catch(() => {});
}

function collapseOthers(name, onSelect, onOpen) {
  for (const other of [...state.expanded]) if (other !== name) toggleExpanded(other);
  if (!state.expanded.has(name)) toggleExpanded(name);
  renderSidebar(onSelect, onOpen);
}

async function clearFinished(list) {
  const targets = idleStopped(list);
  if (!targets.length) return;
  const sure = await confirm({
    title: t('Remove {agents}?', { agents: plural(targets.length, t('stopped agent'), t('stopped agents')) }),
    text: t('They move to the trash for {days} days, with their worktrees and history.', { days: KEEP_DAYS }),
    action: t('Remove all'),
    danger: true,
  });
  if (sure) for (const agent of targets) send({ type: 'remove', agent: agent.id });
}

async function stopEvery(list) {
  const targets = list.filter((agent) => alive(agent) && !agent.starting);
  if (!targets.length) return;
  const sure = await confirm({
    title: t('Stop {agents}?', { agents: plural(targets.length, t('agent'), t('agents')) }),
    text: t('The agent process ends. Its card stays here until you remove it.'),
    action: t('Stop all'),
    danger: true,
  });
  if (sure) for (const agent of targets) send({ type: 'stop', agent: agent.id });
}

export function sessionMenu(event, name, onSelect, onOpen) {
  const list = sessionAgents(name);
  const finished = idleStopped(list).length;
  const running = list.filter((agent) => alive(agent) && !agent.starting).length;
  const dir = state.overview && state.overview.dirs ? state.overview.dirs[name] : null;
  openSideMenu(event, [
    sideItem(t('New agent here'), () => newAgentHere(name, onSelect)),
    sideItem(t('Copy path'), () => copyPath(name), { hint: dir, disabled: !dir }),
    menuSep(),
    sideItem(t('Collapse the others'), () => collapseOthers(name, onSelect, onOpen)),
    menuSep(),
    sideItem(t('Clear the finished'), () => clearFinished(list), { hint: String(finished), disabled: !finished }),
    sideItem(t('Stop all agents'), () => stopEvery(list), { hint: String(running), disabled: !running }),
    sideItem(t('Rename'), () => renameSession(name), { hint: 'F2' }),
    menuSep(),
    sideItem(t('Delete session'), () => deleteSession(name), { danger: true }),
  ]);
}

function agentMenu(event, agent) {
  event.preventDefault();
  event.stopPropagation();
  const removeLabel = alive(agent) ? t('Stop') : t('Remove');
  openMenu(event.currentTarget, [menuItem(t('Rename'), () => rename(agent)), ...agentMuteItems(agent), ...handoffItems(agent), ...prItems(agent), menuItem(removeLabel, () => stopOrRemove(agent))], false);
}

function sessionItem(session, onSelect, onOpen) {
  const agents = sessionAgents(session.name);
  const selected = session.name === state.session;
  const expanded = state.expanded.has(session.name);
  const tally = sessionTally(agents);
  const chevron = h(
    'span',
    {
      class: 'chevron',
      role: 'button',
      'aria-label': expanded ? t('Collapse') : t('Expand'),
      onclick: (event) => {
        event.stopPropagation();
        toggleExpanded(session.name);
        renderSidebar(onSelect, onOpen);
      },
    },
    svg(expanded ? ICON_CHEVRON_DOWN : ICON_CHEVRON_RIGHT),
  );
  const row = h(
    'button',
    { class: 'session-row', type: 'button', dataset: { session: session.name }, onclick: () => onSelect(session.name), oncontextmenu: (event) => sessionMenu(event, session.name, onSelect, onOpen) },
    chevron,
    h('span', { class: 'session-swatch', style: `background:${sessionColor(agents)}` }),
    h('span', { class: 'session-name' }, session.name),
    h('span', { class: 'session-count' }, expanded && tally.busy ? `${tally.busy}/${tally.total}` : String(session.agents)),
  );
  const lines = expanded ? agents.flatMap((agent) => agentLines(agent, onOpen)) : [];
  const classes = ['session', selected ? 'selected' : '', expanded ? 'expanded' : ''].filter(Boolean);
  return h('div', { class: classes.join(' ') }, row, lines);
}

function sessionFlyout(name, onOpen) {
  const session = state.overview ? state.overview.sessions.find((item) => item.name === name) : null;
  if (!session) return null;
  const list = sessionAgents(name);
  const open = (agent) => {
    closeFlyout();
    onOpen(agent);
  };
  return {
    signature: JSON.stringify([name, session.agents, list.map(agentSignature)]),
    build: () => [
      h('div', { class: 'flyout-head' }, h('span', { class: 'flyout-title' }, name), h('span', { class: 'flyout-count' }, plural(session.agents, t('agent'), t('agents')))),
      list.length ? list.flatMap((agent) => agentLines(agent, open)) : [h('span', { class: 'flyout-note' }, t('No agents yet'))],
    ].flat(),
  };
}

function railAgent(agent, onOpen) {
  const meta = agentMeta(agent, now());
  return h(
    'button',
    { class: `rail-chip rail-agent${state.active === agent.id ? ' selected' : ''}`, type: 'button', 'aria-label': agent.name, title: agentTip(agent), dataset: { agent: String(agent.id) }, onclick: () => onOpen(agent), oncontextmenu: (event) => agentMenu(event, agent) },
    summaryIcon(agent.kind),
    h('span', { class: `rail-dot ${meta.dot}` }),
  );
}

function railChip(name, onSelect, onOpen) {
  const chip = h(
    'button',
    {
      type: 'button',
      'aria-label': name,
      dataset: { session: name },
      onclick: () => onSelect(name),
      oncontextmenu: (event) => {
        closeFlyout();
        sessionMenu(event, name, onSelect, onOpen);
      },
    },
  );
  return hoverFlyout(chip, () => sessionFlyout(name, onOpen));
}

function renderRail(sessions, onSelect, onOpen) {
  const names = new Set(sessions.map((session) => session.name));
  for (const name of [...railChips.keys()]) if (!names.has(name)) railChips.delete(name);
  const items = sessions.flatMap((session) => {
    const list = sessionAgents(session.name);
    const bar = h('span', { class: 'rail-bar', style: `background:${sessionColor(list)}` });
    if (state.expanded.has(session.name) && list.length) return [bar, ...list.map((agent) => railAgent(agent, onOpen))];
    const chip = keep(railChips, session.name, '', () => railChip(session.name, onSelect, onOpen));
    const classes = ['rail-chip', 'rail-more', session.name === state.session ? 'selected' : '', inSession(session.name).some(needsYou) ? 'waiting' : ''];
    chip.className = classes.filter(Boolean).join(' ');
    chip.textContent = `+${session.agents}`;
    return [bar, chip];
  });
  place($('session-rail'), items);
}

async function newSession(onSelect) {
  const name = await ask({ title: t('New session'), text: t('A session groups agents you work on together.'), action: t('Create'), placeholder: t('session name') });
  if (!name) return;
  state.pendingSession = name;
  send({ type: 'session', name });
  onSelect(name);
}

const answerAgent = (decision, how, options) => send(answerMessage(decision.id, how, options));

function answerBot(bot, message) {
  send(message(bot.id));
  refreshBots(true);
}

function needsActions(entry, onOpen) {
  const see = () => (entry.bot ? openBot(entry.bot.id) : onOpen(entry.agent));
  const allow = entry.bot ? () => answerBot(entry.bot, approveBotMessage) : entry.decision ? () => answerAgent(entry.decision, 'allow') : null;
  const deny = entry.bot ? () => answerBot(entry.bot, denyBotMessage) : entry.decision ? () => answerAgent(entry.decision, 'keys', { keys: ['Escape'] }) : null;
  const act = (work) => (event) => {
    event.stopPropagation();
    work();
  };
  return h(
    'div',
    { class: 'needs-actions' },
    allow ? h('button', { class: 'needs-allow', type: 'button', onclick: act(allow) }, t('Allow')) : null,
    deny ? h('button', { class: 'needs-deny', type: 'button', onclick: act(deny) }, t('Deny')) : null,
    h('button', { class: 'needs-see', type: 'button', onclick: act(see) }, t('See')),
  );
}

function needsItem(entry, open, onOpen) {
  const { agent, bot } = entry;
  const icon = bot ? h('span', { class: 'needs-icon', html: mascotSvg(bot, 'waiting', 14) }) : summaryIcon(agent.kind);
  const name = bot ? bot.name : agent.name;
  const where = bot ? t('Bot') : agent.session;
  const see = () => (bot ? openBot(bot.id) : onOpen(agent));
  return h(
    'div',
    { class: `needs-item${open ? ' open' : ''}`, dataset: { needs: entry.key }, onclick: see },
    h('div', { class: 'needs-line' }, icon, h('span', { class: 'needs-name' }, name), h('span', { class: 'needs-age', dataset: { since: String(entry.since) } }, entry.since ? shortAge(now() - entry.since) : '')),
    h('div', { class: 'needs-what' }, bot ? null : h('span', { class: 'session-swatch small', style: `background:${agent.color || 'var(--color-text-faint)'}` }), h('span', null, `${where} · ${entry.verb}`)),
    entry.detail ? h('div', { class: 'needs-detail' }, entry.detail) : null,
    open ? needsActions(entry, onOpen) : null,
  );
}

function renderNeeds(onOpen) {
  const queue = needsQueue(state.orchestrator, agents(), botsList());
  const section = $('needs-section');
  section.hidden = queue.length === 0;
  const host = $('needs-list');
  const signature = JSON.stringify([queue.map((entry) => [entry.key, entry.agent && entry.agent.name, entry.bot && entry.bot.name, entry.decision && entry.decision.id, entry.verb, entry.detail]), language()]);
  if (host.dataset.signature !== signature) {
    host.dataset.signature = signature;
    $('needs-count').textContent = String(queue.length);
    host.replaceChildren(...queue.map((entry, at) => needsItem(entry, at === 0, onOpen)));
  }
  for (const node of host.querySelectorAll('[data-since]')) if (Number(node.dataset.since)) node.textContent = shortAge(now() - Number(node.dataset.since));
}

const UNFOLD_MS = 320;
const usageCards = new Map();
const usageFrame = new Map();
const usageRings = new Map();
const usageChips = new Map();
const railChips = new Map();
let ringEntries = [];

function usageRow(window) {
  const used = Math.max(0, Math.min(100, window.used));
  return h(
    'div',
    { class: 'usage-row' },
    h(
      'div',
      { class: 'usage-line' },
      h('span', { class: 'usage-label' }, t(window.label)),
      h('span', { class: 'usage-reset', dataset: window.resetsAt ? { resets: String(window.resetsAt) } : {} }),
      h('span', { class: 'usage-pct', style: `color:${window.used >= USAGE_WARN ? usageColor(window.used) : 'var(--color-text)'}` }, `${Math.round(window.used)}%`),
    ),
    h('div', { class: 'usage-bar' }, h('div', { class: 'usage-fill', style: `width:${used}%;--fill:${usageColor(window.used)}` })),
    window.label === WEEKLY_USAGE && window.resetsAt ? h('span', { class: 'usage-moment', dataset: { moment: String(window.resetsAt) } }) : null,
  );
}

function usageCard(entry) {
  const icon = providerIcon(entry.kind);
  const funds = entry.credits !== null && entry.credits !== undefined
    ? h('span', { class: 'usage-funds' }, t('funds {amount}', { amount: `$${entry.credits.toFixed(2)}` }))
    : null;
  return h(
    'div',
    { class: 'usage-card', style: `--tone:${kindColor(entry.kind)}` },
    h('div', { class: 'usage-provider' }, h('span', { class: 'usage-icon' }, icon ? svg(icon) : null), h('span', { class: 'usage-kind' }, label(entry.kind)), funds),
    entry.windows.map(usageRow),
    entry.problem ? h('span', { class: 'usage-note' }, t(entry.problem)) : null,
  );
}

function usageFlyout(kind) {
  const entry = ringEntries.find((item) => item.kind === kind);
  return entry ? { signature: JSON.stringify(entry), build: () => [usageCard(entry)] } : null;
}

function planRing(rings, entry) {
  const ring = keep(rings, entry.kind, JSON.stringify(entry), () => hoverFlyout(usageRing(entry), () => usageFlyout(entry.kind)));
  ring.setAttribute('aria-label', ringTip(entry, now()));
  return ring;
}

function renderRings(entries) {
  const host = $('usage-rings');
  host.hidden = !entries.length;
  ringEntries = entries;
  place(host, entries.map((entry) => planRing(usageRings, entry)));
}

function unfold() {
  const host = $('usage');
  host.classList.add('unfolding');
  setTimeout(() => host.classList.remove('unfolding'), UNFOLD_MS);
}

function usageToggle(open) {
  return h(
    'button',
    {
      class: 'usage-toggle',
      type: 'button',
      'aria-expanded': String(open),
      title: open ? t('Show fewer') : t('Show details'),
      onclick: () => {
        toggleUsage();
        if (state.usageOpen) unfold();
        renderUsage();
      },
    },
    h('span', { class: 'usage-ago' }),
    open ? svg(ICON_CHEVRON_DOWN) : null,
  );
}

function renderUsage() {
  const host = $('usage');
  const entries = usageOrder(state.usage || [], agents().map((agent) => agent.kind));
  if (!entries.length) {
    host.hidden = true;
    renderRings([]);
    return;
  }
  host.hidden = false;
  renderRings(entries);
  const toggle = keep(usageFrame, 'toggle', String(state.usageOpen), () => usageToggle(state.usageOpen));
  toggle.querySelector('.usage-ago').textContent = state.usageAt ? `${t('Plan usage')} · ${shortAge(Date.now() - state.usageAt)}` : t('Plan usage');
  const body = state.usageOpen
    ? keep(usageFrame, 'list', '', () => h('div', { class: 'usage-list' }))
    : keep(usageFrame, 'folded', '', () => h('div', { class: 'usage-folded' }));
  place(body, state.usageOpen
    ? entries.map((entry) => keep(usageCards, entry.kind, JSON.stringify(entry), () => usageCard(entry)))
    : [...entries.map((entry) => planRing(usageChips, entry)), toggle]);
  place(host, state.usageOpen ? [toggle, body] : [body]);
  host.classList.toggle('open', state.usageOpen);
  tickResets(host);
}

function viewRow(view, count, active, modified) {
  return h(
    'button',
    {
      class: `session-row view-row${active ? ' active' : ''}`,
      type: 'button',
      dataset: { view: String(view.id) },
      'aria-pressed': String(active),
      title: modified ? t('{name} · changed since it was saved', { name: view.name }) : view.name,
      onclick: () => chooseView(view),
      oncontextmenu: (event) => openViewMenu(event, view),
    },
    h('span', { class: 'chevron' }, svg(ICON_BOOKMARK)),
    h('span', { class: 'session-name' }, view.name),
    modified ? h('span', { class: 'view-modified', role: 'img', 'aria-label': t('Changed since it was saved') }, '•') : null,
    h('span', { class: 'session-count' }, String(count)),
  );
}

function renderViews() {
  const views = currentViews();
  const section = $('views-section');
  section.hidden = views.length === 0;
  if (!views.length) {
    $('saved-views').dataset.signature = '';
    return;
  }
  const counts = viewCounts(views, inSession(), state.usage || [], agents());
  const { view: active, modified } = currentView();
  const signature = JSON.stringify([views, [...counts], active && active.id, modified]);
  const host = $('saved-views');
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  host.replaceChildren(...views.map((view) => viewRow(view, counts.get(view.id), Boolean(active) && active.id === view.id, modified && active.id === view.id)));
}

function renderTrash() {
  const count = trashCount(state.overview);
  const section = $('trash-section');
  section.hidden = count === 0;
  const host = $('trash-entry');
  if (!count) {
    host.dataset.signature = '';
    return;
  }
  if (host.dataset.signature === String(count)) return;
  host.dataset.signature = String(count);
  host.replaceChildren(
    h(
      'button',
      { class: 'session-row view-row', type: 'button', title: t('Deleted agents and sessions stay here for {days} days, with their worktrees and history.', { days: KEEP_DAYS }), onclick: openTrash },
      h('span', { class: 'chevron' }, svg(ICON_TRASH)),
      h('span', { class: 'session-name' }, t('Trash')),
      h('span', { class: 'session-count' }, String(count)),
    ),
  );
}

export function renderOverviewNav() {
  const list = inSession();
  const waiting = list.filter(needsYou).length;
  const note = $('overview-note');
  const signature = JSON.stringify([state.session, list.length, waiting, language()]);
  if (note.dataset.signature === signature) return;
  note.dataset.signature = signature;
  note.textContent = String(waiting);
  note.hidden = !waiting;
  $('open-overview').title = [
    t('Overview'),
    [state.session, plural(list.length, t('agent'), t('agents'))].filter(Boolean).join(' · '),
    waiting ? (waiting === 1 ? t('{count} needs you', { count: waiting }) : t('{count} need you', { count: waiting })) : null,
  ].filter(Boolean).join('\n');
}

export function renderSidebar(onSelect, onOpen) {
  $('host').textContent = state.host;
  const overview = state.overview;
  const host = $('sessions');
  const signature = overview
    ? JSON.stringify([
        state.session,
        state.active,
        [...state.expanded],
        overview.sessions.map((session) => [session.name, session.agents, sessionAgents(session.name).map(agentSignature)]),
        language(),
      ])
    : '';
  if (overview && host.dataset.signature !== signature) {
    host.dataset.signature = signature;
    const items = overview.sessions.map((session) => sessionItem(session, onSelect, onOpen));
    host.replaceChildren(...items);
    renderRail(overview.sessions, onSelect, onOpen);
  }
  for (const node of document.querySelectorAll('#sessions .summary-meta[data-since], #flyout .summary-meta[data-since]')) node.textContent = shortAge(now() - Number(node.dataset.since));
  if (overview) renderNeeds(onOpen);
  renderViews();
  renderTrash();
  renderUsage();
  paintFlyout();
  renderFind();
}

export function spinSidebar() {
  for (const node of document.querySelectorAll('#sessions [data-spin], #flyout [data-spin]')) node.textContent = SPINNER[state.frame % SPINNER.length];
}

export function promptNewSession(onSelect) {
  return newSession(onSelect);
}

export function initSidebarActions(onSelect) {
  $('new-session').addEventListener('click', () => newSession(onSelect));
}

function initPanelWidth({ handle, key, property, clamp, fallback, min, max, fromPointer, growKey }) {
  let width = clamp(storage.get(key));
  const apply = (value) => {
    width = clamp(value);
    document.documentElement.style.setProperty(property, `${width}px`);
    handle.setAttribute('aria-valuenow', String(width));
  };
  const save = () => storage.set(key, width === fallback ? null : String(width));
  handle.setAttribute('aria-valuemin', String(min));
  handle.setAttribute('aria-valuemax', String(max));
  apply(width);
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('resizing');
    document.documentElement.classList.add('resizing-panel');
  });
  handle.addEventListener('pointermove', (event) => {
    if (handle.hasPointerCapture(event.pointerId)) apply(fromPointer(event));
  });
  handle.addEventListener('lostpointercapture', () => {
    handle.classList.remove('resizing');
    document.documentElement.classList.remove('resizing-panel');
    save();
  });
  handle.addEventListener('dblclick', () => {
    apply(fallback);
    save();
  });
  handle.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    apply(width + (event.key === growKey ? WIDTH_STEP : -WIDTH_STEP));
    save();
  });
}

function initPanelToggle({ button, key, name, collapseText, expandText, collapseIcon, expandIcon, onToggle }) {
  let collapsed = storage.get(key) === 'on';
  let settling = 0;
  const paint = () => {
    const text = collapsed ? expandText : collapseText;
    document.documentElement.dataset[name] = collapsed ? 'collapsed' : 'open';
    button.setAttribute('aria-expanded', String(!collapsed));
    button.setAttribute('aria-label', text);
    button.title = text;
    button.replaceChildren(svg(collapsed ? expandIcon : collapseIcon));
  };
  paint();
  button.addEventListener('click', () => {
    collapsed = !collapsed;
    storage.set(key, collapsed ? 'on' : null);
    clearTimeout(settling);
    const ms = motionMs('--motion-slow');
    paint();
    if (ms) {
      document.documentElement.dataset[name] = collapsed ? 'closing' : 'opening';
      settling = setTimeout(paint, ms);
    }
    onToggle();
  });
}

export function initPanelToggles(onToggle) {
  initPanelToggle({
    button: $('sidebar-toggle'),
    key: SIDEBAR_COLLAPSED_KEY,
    name: 'sidebar',
    collapseText: t('Collapse the sidebar'),
    expandText: t('Expand the sidebar'),
    collapseIcon: ICON_SIDEBAR_COLLAPSE,
    expandIcon: ICON_SIDEBAR_EXPAND,
    onToggle: () => {
      $('sidebar-scroll').scrollTop = 0;
      onToggle();
    },
  });
  initPanelToggle({
    button: $('details-toggle'),
    key: DETAILS_COLLAPSED_KEY,
    name: 'details',
    collapseText: t('Collapse the agent panel'),
    expandText: t('Expand the agent panel'),
    collapseIcon: ICON_DETAILS_COLLAPSE,
    expandIcon: ICON_DETAILS_EXPAND,
    onToggle,
  });
}

export function initSidebarWidth() {
  initPanelWidth({
    handle: $('sidebar-resize'),
    key: WIDTH_KEY,
    property: '--sidebar',
    clamp: sidebarWidth,
    fallback: SIDEBAR_DEFAULT,
    min: SIDEBAR_MIN,
    max: SIDEBAR_MAX,
    fromPointer: (event) => event.clientX,
    growKey: 'ArrowRight',
  });
}

export function initDetailsWidth() {
  initPanelWidth({
    handle: $('details-resize'),
    key: DETAILS_WIDTH_KEY,
    property: '--details',
    clamp: detailsWidth,
    fallback: DETAILS_DEFAULT,
    min: DETAILS_MIN,
    max: DETAILS_MAX,
    fromPointer: (event) => $('details').getBoundingClientRect().right - event.clientX - DETAILS_HANDLE_GAP,
    growKey: 'ArrowLeft',
  });
}
