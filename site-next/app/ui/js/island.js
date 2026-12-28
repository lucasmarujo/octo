import { mark, spinner, usesKai } from './brand.js';
import { BOTS_REFRESH_MS, botStatus } from './bots.js';
import { $, h, svg } from './dom.js';
import { SPINNER, activity, duration, elapsed, glyph, kindColor, kindMark, nameTone, plural, shortAge, usageOrder, usageShown } from './format.js';
import { applyStatic, language, languageStale, t } from './i18n.js';
import { focusNote, focusScope, outsideFocus } from './focus.js';
import { ICON_ARROW_UP_RIGHT, ICON_EYE, providerIcon } from './icons.js';
import { miniPlayer, player, sourceList, sourcePicker, tickPlayer, trackPill } from './islandplayer.js';
import { SILENT, dictating, paintBars, voiceAfter, voiceAt, voiceCluster, voiceMic, voiceSignature, voiceStart } from './islandvoice.js';
import { REMIND_AFTER_MS, botPlace, heldByBots, islandAgents, islandBots, islandCounts, islandGroups, islandShape, mediaArt, pendingCount, pillMode, selectedSource, trackKey } from './islandview.js';
import { planChip, planWarning, warnPercent } from './handoff.js';
import { glyph as kai, moodOf } from './kai.js';
import { mascotSvg } from './mascot.js';
import { muteFlag, muteSignature, quietHere, rulesOf } from './mute.js';
import { formatTime, whenText } from './routines.js';
import { applyTheme } from './theme.js';
import { channel, invoke } from './transport.js';
import { ringTip, systemMeters, usageRing, watchSystemUsage } from './usageview.js';

const SPIN_MS = 100;
const TICK_MS = 1000;
const HOVER_EVENT = 'island-hover';
const LAYOUT_EVENT = 'island-layout';
const MEDIA_EVENT = 'island-media';
const VOICE_EVENT = 'transcribe';
const PAUSED_MARK = '‖';
const DONE_MARK = '✓';
const IDLE_MARK = '●';
const MAX_STAGGER = 12;
const START_AFTER_PX = 6;
const BOTS_SETTLE_MS = 1500;
const FACE_PILL = 16;
const FACE_ROW = 22;
const FACE_HEAD = 26;
const MINUTES_PER_HOUR = 60;

const view = {
  overview: null, usage: [], skew: 0, frame: 0, open: false, notch: null, layout: null, shape: '', spinning: 0,
  bots: [], media: null, art: { key: '', art: null }, panel: 'activity', zone: 'activity', request: null, snoozed: new Map(), agentsSignature: '', botsTimer: 0,
  voice: SILENT, hover: false, held: false,
};
let primaryNotch;

const now = () => Date.now() - view.skew;
const shown = () => (view.overview ? islandAgents(view.overview.agents) : []);
const source = () => selectedSource(view.media);
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const face = (bot, mood, size) => h('span', { class: 'island-face', html: mascotSvg(bot, mood, size) });

function brand(mood) {
  if (usesKai()) return kai(mood);
  return mood === 'working' ? spinner() : mark();
}

function chip(tone, sign, count, title, spin) {
  return h('span', { class: `island-chip ${tone}`, title }, h('span', { class: 'glyph', dataset: spin ? { spin: '1' } : {} }, sign), String(count));
}

function chips(counts) {
  const needs = counts.needs === 1 ? t('{count} needs you', { count: counts.needs }) : t('{count} need you', { count: counts.needs });
  const list = [
    counts.working ? chip('t-working', SPINNER[view.frame % SPINNER.length], counts.working, t('{count} working', { count: counts.working }), true) : null,
    counts.needs ? chip('t-yellow', PAUSED_MARK, counts.needs, needs) : null,
    counts.done ? chip('t-green', DONE_MARK, counts.done, t('{count} done', { count: counts.done })) : null,
  ].filter(Boolean);
  if (!list.length && counts.idle) list.push(chip('t-faint', IDLE_MARK, counts.idle, t('{count} idle', { count: counts.idle })));
  return list;
}

function botBadge(bots) {
  if (!bots.waiting.length) return null;
  const count = bots.waiting.length;
  const title = count === 1 ? t('{count} bot waits for you', { count }) : t('{count} bots wait for you', { count });
  return h('span', { class: 'island-chip island-bot-chip t-yellow', title }, face(bots.waiting[0], 'waiting', FACE_PILL), String(count));
}

const focusInfo = (scope, agents) => (scope ? { title: focusNote(scope, agents, now()) } : null);

const focusPill = (focus) => (focus ? h('span', { class: 'island-focus', title: focus.title }, svg(ICON_EYE), t('Focus')) : null);

function paint(host, signature, build) {
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  host.replaceChildren(...build());
}

function usageRings(entries) {
  const usage = usageShown(entries, false);
  return usage.length ? h('span', { class: 'island-usage-rings' }, usage.map((entry) => {
    const ring = usageRing(entry);
    const tip = ringTip(entry, now());
    ring.setAttribute('aria-label', tip);
    ring.title = tip;
    return ring;
  })) : null;
}

function requestOf(bot) {
  const agent = view.overview ? view.overview.agents.find((one) => one.id === bot.waiting) || null : null;
  const pr = agent && agent.pr && agent.pr.number ? `PR #${agent.pr.number}` : null;
  return { bot, agent, pr, where: [agent && agent.project, pr].filter(Boolean).join(' / '), since: agent ? agent.stateSince || 0 : 0, question: agent ? activity(agent).text : '' };
}

const waitedFor = (request) => (request.since ? shortAge(now() - request.since) : '');

function signalPill(calling) {
  const request = requestOf(calling[0]);
  const more = calling.length > 1 ? h('span', { class: 'island-signal-more' }, `+${calling.length - 1}`) : null;
  return [
    h('span', { class: 'island-leading' }, h('span', { class: 'island-mark' }, brand('needs')), face(request.bot, 'waiting', FACE_PILL)),
    view.notch ? h('span', { class: 'island-gap' }) : null,
    h('span', { class: 'island-chips island-signal' }, h('span', { class: 'island-signal-text' }, t('{name} is waiting for you', { name: request.bot.name })), more, h('span', { class: 'island-signal-age' }, waitedFor(request))),
  ];
}

function voicePill(mood, entries) {
  return [
    h('span', { class: 'island-leading' }, h('span', { class: 'island-mark' }, brand(mood)), systemMeters(), usageRings(entries)),
    view.notch ? h('span', { class: 'island-gap' }) : null,
    voiceCluster(view.voice, { cancel: cancelVoice, send: () => voiceCommand('stop') }),
  ];
}

function renderVoicePill(mood, look, entries) {
  const host = $('island-pill');
  if (host.dataset.mode === 'voice' && host.querySelector('button:active')) return;
  paint(host, JSON.stringify(['voice', mood, look, entries, voiceSignature(view.voice)]), () => voicePill(mood, entries).filter(Boolean));
  host.dataset.mode = 'voice';
}

function renderPill(counts, mood, look, entries, focus, bots, playing) {
  const mode = pillMode(playing, bots.calling, dictating(view.voice));
  if (mode === 'voice') {
    renderVoicePill(mood, look, entries);
    return;
  }
  const signal = mode === 'signal' ? [bots.calling.map((bot) => [bot.id, bot.name, bot.avatarSeed, bot.avatarColor]), waitedFor(requestOf(bots.calling[0]))] : null;
  const track = mode === 'music' ? [trackKey(playing), view.art.art ? view.art.key : ''] : null;
  const badge = bots.waiting.map((bot) => [bot.id, bot.avatarSeed, bot.avatarColor]);
  paint($('island-pill'), JSON.stringify([counts, mood, look, entries, focus && focus.title, mode, signal, track, badge, voiceSignature(view.voice)]), () => {
    if (mode === 'signal') return [...signalPill(bots.calling), voiceMic(view.voice)].filter(Boolean);
    return [
      h('span', { class: 'island-leading' },
        h('span', { class: 'island-mark' }, brand(mood)),
        systemMeters(),
        usageRings(entries),
      ),
      view.notch ? h('span', { class: 'island-gap' }) : null,
      h('span', { class: 'island-chips' }, [focusPill(focus), ...chips(counts), botBadge(bots), mode === 'music' ? trackPill(playing, view.art.art) : null, voiceMic(view.voice)].filter(Boolean)),
    ].filter(Boolean);
  });
  $('island-pill').dataset.mode = mode;
}

function summary(counts, projects) {
  if (!counts.total) return t('No agents yet');
  return t('{agents} across {projects}', { agents: plural(counts.total, t('agent'), t('agents')), projects: plural(projects, t('project'), t('projects')) });
}

function home(mood, counts, projects) {
  return h('button', { class: 'island-home', type: 'button', title: summary(counts, projects), 'aria-label': t('Open Octo'), onclick: () => open(null) }, h('span', { class: 'island-mark' }, brand(mood)), h('span', { class: 'island-title' }, 'Octo'));
}

function pendingBadge(pending) {
  if (!pending) return null;
  const text = pending === 1 ? t('{count} pending item', { count: pending }) : t('{count} pending items', { count: pending });
  return h('button', { class: 'island-pending', type: 'button', onclick: () => setPanel('activity') }, text);
}

function activityHead(counts, mood, projects, entries, focus, bots) {
  return [
    home(mood, counts, projects),
    h('span', { class: 'island-title-line' }, systemMeters(), usageRings(entries)),
    h('span', { class: 'island-chips' }, [focusPill(focus), ...chips(counts), botBadge(bots)].filter(Boolean)),
    voiceStart(view.voice, () => voiceCommand('start')),
  ].filter(Boolean);
}

function musicHead(counts, mood, projects, pending, playing) {
  return [home(mood, counts, projects), pendingBadge(pending), h('span', { class: 'grow' }), playing ? sourcePicker(playing, () => setPanel('sources')) : null, voiceStart(view.voice, () => voiceCommand('start'))].filter(Boolean);
}

function sourcesHead() {
  const count = view.media ? view.media.sources.length : 0;
  return [
    h('button', { class: 'island-head-title', type: 'button', onclick: () => setPanel('music') }, t('Audio sources')),
    h('span', { class: 'grow' }),
    h('span', { class: 'island-head-note' }, t('{count} available', { count })),
  ];
}

function requestHead(request) {
  const waited = waitedFor(request);
  return [
    face(request.bot, 'waiting', FACE_HEAD),
    h('span', { class: 'island-heading' }, h('span', { class: 'island-title' }, request.bot.name), h('span', { class: 'island-sub t-yellow' }, waited ? t('Waiting for you · {time}', { time: waited }) : t('Waiting for you'))),
    h('button', { class: 'island-link', type: 'button', onclick: () => openBot(request.bot.id, 'history') }, t('History'), svg(ICON_ARROW_UP_RIGHT)),
  ];
}

function renderHead(counts, mood, look, projects, entries, focus, bots, playing, pending) {
  const request = view.panel === 'request' ? bots.waiting.find((bot) => bot.id === view.request) : null;
  const signature = JSON.stringify([view.panel, counts, mood, look, projects, entries, focus && focus.title, bots.waiting.map((bot) => [bot.id, bot.name]), playing && [playing.id, playing.app, playing.browser], pending, request && waitedFor(requestOf(request)), voiceSignature(view.voice)]);
  paint($('island-head'), signature, () => {
    if (view.panel === 'music') return musicHead(counts, mood, projects, pending, playing);
    if (view.panel === 'sources') return sourcesHead();
    if (request) return requestHead(requestOf(request));
    return activityHead(counts, mood, projects, entries, focus, bots);
  });
}

function icon(kind) {
  const provider = providerIcon(kind);
  return h('span', { class: 'summary-icon' }, provider ? svg(provider) : h('span', { class: 'summary-mark', style: `color:${kindColor(kind)}` }, kindMark(kind)));
}

function time(agent) {
  const spent = elapsed(agent, now());
  return h('span', { class: `island-time ${spent ? spent.tone : ''}`, dataset: { agent: String(agent.id) } }, spent ? spent.text : '');
}

const planOf = (agent) => planWarning(agent, view.usage, warnPercent(view.overview), now(), view.overview ? view.overview.agents : []);

function planMark(agent) {
  const warning = planOf(agent);
  return warning ? planChip(warning, { short: true }) : null;
}

function row(agent, index) {
  const sign = glyph(agent, view.frame);
  const doing = activity(agent);
  return h(
    'button',
    { class: 'island-row', type: 'button', style: `--i:${Math.min(index, MAX_STAGGER)}`, title: [agent.name, doing.text].filter(Boolean).join(' · '), onclick: () => open(agent.id) },
    h('span', { class: `glyph ${sign.tone}`, dataset: sign.spin ? { spin: '1' } : {} }, sign.text),
    icon(agent.kind),
    h('span', { class: `island-name ${nameTone(agent)}` }, agent.name),
    muteFlag(rulesOf(view.overview), agent, now()),
    planMark(agent),
    h('span', { class: `island-doing ${doing.tone}` }, doing.text || ''),
    time(agent),
  );
}

function renderList(layout) {
  const signature = JSON.stringify([layout.more, layout.groups.map((group) => [group.project, group.color, group.agents.map((agent) => [agent.id, agent.name, agent.kind, agent.state, agent.starting, agent.activity, agent.exit, planOf(agent), muteSignature(rulesOf(view.overview), agent, now())])])]);
  paint($('island-list'), signature, () => {
    let index = 0;
    const groups = layout.groups.map((group) =>
      h(
        'section',
        { class: 'island-group' },
        h('span', { class: 'island-project caps' }, h('span', { class: 'island-swatch', style: `background:${group.color}` }), h('span', { class: 'island-project-name' }, group.project)),
        group.agents.map((agent) => row(agent, index++)),
      ),
    );
    return layout.more ? [...groups, h('span', { class: 'island-more' }, t('and {count} more', { count: layout.more }))] : groups;
  });
  $('island-list').hidden = !layout.groups.length;
}

function botLine(bot) {
  const at = now();
  const place = botPlace(bot, at);
  if (place === 'running') return { text: t('Running'), tone: 't-working', time: bot.last ? duration(at - bot.last.at) : '' };
  if (place === 'next') {
    const date = new Date(bot.nextDue);
    return { text: t('Next run'), tone: 't-muted', time: sameDay(bot.nextDue, at) ? formatTime(date.getHours() * MINUTES_PER_HOUR + date.getMinutes()) : whenText(bot.nextDue, at) };
  }
  const status = botStatus(bot, at);
  return { text: status.text, tone: `t-${status.tone === 'faint' ? 'faint' : 'muted'}`, time: '' };
}

function botCard(bot) {
  const request = requestOf(bot);
  const snoozed = view.snoozed.get(bot.id) > now();
  return h(
    'div',
    { class: `island-bot-card${snoozed ? ' snoozed' : ''}` },
    h('button', { class: 'island-bot-main', type: 'button', onclick: () => showRequest(bot.id) }, face(bot, 'waiting', FACE_HEAD), h('span', { class: 'island-bot-text' }, h('span', { class: 'island-bot-name' }, bot.name), h('span', { class: 'island-bot-sub' }, [t('Waiting for your approval'), request.pr].filter(Boolean).join(' · ')))),
    h('button', { class: 'island-review', type: 'button', onclick: () => openBot(bot.id, 'chat') }, t('Review'), svg(ICON_ARROW_UP_RIGHT)),
  );
}

function botRow(bot) {
  const line = botLine(bot);
  return h(
    'button',
    { class: 'island-bot-row', type: 'button', onclick: () => openBot(bot.id, 'history'), title: bot.name },
    face(bot, botPlace(bot, now()) === 'running' ? 'working' : 'idle', FACE_ROW),
    h('span', { class: 'island-bot-name' }, bot.name),
    h('span', { class: `island-bot-status ${line.tone}` }, line.text),
    h('span', { class: 'island-time' }, line.time),
  );
}

function renderBots(bots) {
  const signature = JSON.stringify([bots.total, bots.rows.map((bot) => [bot.id, bot.name, bot.avatarSeed, bot.avatarColor, botLine(bot), view.snoozed.get(bot.id) > now(), requestOf(bot).pr]), language()]);
  paint($('island-bots'), signature, () => [
    h('div', { class: 'island-section-head' }, h('span', { class: 'caps' }, t('Bots')), h('span', { class: 'island-section-count' }, String(bots.total)), h('span', { class: 'grow' }), h('button', { class: 'island-link', type: 'button', onclick: () => openBot(null, 'list') }, t('See all bots'), svg(ICON_ARROW_UP_RIGHT))),
    ...bots.rows.map((bot) => (botPlace(bot, now()) === 'waiting' ? botCard(bot) : botRow(bot))),
  ]);
  $('island-bots').hidden = !bots.total;
}

const mediaSignature = (playing) => JSON.stringify([trackKey(playing), playing && [playing.playback, playing.can, playing.volume, playing.durationMs, playing.browser], view.art.art ? view.art.key : '', language()]);

function renderMini(playing) {
  paint($('island-mini-host'), mediaSignature(playing), () => (playing ? [miniPlayer(playing, view.art.art, control, () => setPanel('music'))] : []));
  $('island-mini-host').hidden = !playing;
  $('island-activity').toggleAttribute('data-playing', Boolean(playing));
}

function renderMusic(playing) {
  paint($('island-music'), mediaSignature(playing), () => (playing ? [player(playing, view.art.art, view.media.sampledAt, Date.now(), { act: control, seek, volume })] : [h('span', { class: 'island-empty' }, t('Nothing is playing'))]));
}

function renderSources() {
  const sources = view.media ? view.media.sources : [];
  const signature = JSON.stringify([sources.map((one) => [one.id, one.app, one.title, one.playback, one.selected]), language()]);
  paint($('island-sources'), signature, () => sourceList(view.media || { sources: [] }, pick));
}

function renderRequest(bots) {
  const bot = bots.waiting.find((one) => one.id === view.request);
  if (!bot) return;
  const request = requestOf(bot);
  paint($('island-request'), JSON.stringify([bot.id, request.where, request.question, language()]), () => [
    request.where ? h('span', { class: 'caps island-request-where' }, request.where) : null,
    h('span', { class: 'island-request-question' }, request.question || t('Waiting for your approval')),
    h('span', { class: 'island-request-detail' }, t('The run waits for your decision.')),
    h('div', { class: 'island-request-actions' },
      h('button', { class: 'island-review', type: 'button', onclick: () => openBot(bot.id, 'chat') }, t('Review in chat'), svg(ICON_ARROW_UP_RIGHT)),
      h('button', { class: 'island-later', type: 'button', onclick: () => remindLater(bot.id) }, t('Remind me in 5 min')),
    ),
  ].filter(Boolean));
}

function tickTimes() {
  const agents = new Map(shown().map((agent) => [String(agent.id), agent]));
  for (const node of $('island-list').querySelectorAll('.island-time')) {
    const spent = agents.has(node.dataset.agent) ? elapsed(agents.get(node.dataset.agent), now()) : null;
    if (spent && node.textContent !== spent.text) node.textContent = spent.text;
  }
}

function tickMedia() {
  if (view.open && view.panel === 'music' && view.media) tickPlayer($('island-music'), source(), view.media.sampledAt, Date.now());
  if (!view.open && $('island-pill').dataset.mode === 'signal') render();
}

function fit() {
  if (!view.layout) return;
  const [island, pill, panel] = [$('island'), $('island-pill'), $('island-panel')];
  const shape = islandShape(
    { width: pill.offsetWidth, height: pill.offsetHeight },
    { width: panel.offsetWidth, height: panel.offsetHeight },
    view.notch, view.open, view.layout, { width: window.innerWidth, height: window.innerHeight }, view.held,
  );
  const { x, y, width, height } = shape.shown;
  Object.assign(island.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  const reported = JSON.stringify([shape.collapsed, shape.expanded]);
  if (reported !== view.shape) {
    view.shape = reported;
    invoke('island_shape', { shape: { collapsed: shape.collapsed, expanded: shape.expanded } }).catch(() => {});
  }
  if (!island.hasAttribute('data-ready')) requestAnimationFrame(() => island.setAttribute('data-ready', ''));
}

function spin() {
  view.frame += 1;
  const text = SPINNER[view.frame % SPINNER.length];
  for (const node of document.querySelectorAll('[data-spin]')) node.textContent = text;
}

function keepSpinning(on) {
  if (on && !view.spinning) view.spinning = setInterval(spin, SPIN_MS);
  if (!on && view.spinning) {
    clearInterval(view.spinning);
    view.spinning = 0;
  }
}

function settlePanel(bots, playing) {
  const stale = (view.panel === 'request' && !bots.waiting.some((bot) => bot.id === view.request)) || (['music', 'sources'].includes(view.panel) && !playing);
  if (stale) view.panel = 'activity';
  $('island').dataset.panel = view.panel;
}

function render() {
  const agents = shown();
  const scope = focusScope(view.overview, agents, view.usage, now());
  const counts = islandCounts(agents, (agent) => quietHere(rulesOf(view.overview), agent, now()) || outsideFocus(scope, agent), heldByBots(view.bots));
  const mood = moodOf(agents);
  const layout = islandGroups(agents);
  const look = [usesKai(), document.documentElement.dataset.theme, language()];
  const usage = usageOrder(view.usage, agents.map((agent) => agent.kind));
  const bots = islandBots(view.bots, now(), view.snoozed);
  const playing = source();
  settlePanel(bots, playing);
  $('island').dataset.mood = mood;
  $('island').toggleAttribute('data-calling', bots.calling.length > 0);
  $('island').toggleAttribute('data-voice', dictating(view.voice));
  const focus = focusInfo(scope, agents);
  renderPill(counts, mood, look, usage, focus, bots, playing);
  renderHead(counts, mood, look, layout.projects, usage, focus, bots, playing, pendingCount(agents, view.bots));
  renderBots(bots);
  renderList(layout);
  renderMini(playing);
  renderMusic(playing);
  renderSources();
  renderRequest(bots);
  keepSpinning(counts.working > 0);
  fit();
}

function open(agent) {
  invoke('island_open', { agent }).catch(() => {});
}

function openBot(id, screen) {
  invoke('island_open', { agent: null, bot: { id, screen } }).catch(() => {});
}

function setPanel(panel) {
  view.panel = panel;
  render();
}

function showRequest(id) {
  view.request = id;
  setPanel('request');
}

function remindLater(id) {
  view.snoozed.set(id, now() + REMIND_AFTER_MS);
  setPanel('activity');
  setTimeout(render, REMIND_AFTER_MS);
}

function onMedia(status) {
  if (!status) return;
  view.media = status;
  view.art = mediaArt(view.art, status);
  render();
}

function control(action, value) {
  const request = value === undefined ? { action } : { action, value };
  invoke('media_action', { action: request, source: null }).then(onMedia).catch(() => {});
}

const seek = (at) => control('seek', { kind: 'to', value: at });
const volume = (level) => control('volume', level);

function pick(id) {
  invoke('media_select', { source: id }).then((status) => {
    onMedia(status);
    setPanel('music');
  }).catch(() => {});
}

function voiceCommand(action) {
  invoke('transcribe_command', { action }).catch(() => {});
}

function setVoice(voice) {
  const repaint = JSON.stringify(voiceSignature(voice)) !== JSON.stringify(voiceSignature(view.voice));
  view.voice = voice;
  if (!repaint) {
    paintBars($('island-pill'), voice.levels);
    return;
  }
  view.held = dictating(voice) || (view.held && view.hover);
  if (view.held && view.open) setOpen(false);
  else render();
}

function cancelVoice() {
  voiceCommand('cancel');
  setVoice(voiceAt(view.voice, 'ready'));
}

function askVoice() {
  const before = view.voice;
  invoke('transcribe_status').then((status) => {
    if (view.voice === before) setVoice(voiceAt(before, status.phase));
  }).catch(() => {});
}

function setHover(on) {
  view.hover = on;
  if (!on) view.held = dictating(view.voice);
  setOpen(on && !view.held);
}

function askBots() {
  invoke('island_bots').then((bots) => {
    view.bots = Array.isArray(bots) ? bots : [];
    render();
  }).catch(() => {});
}

function watchBots(agents) {
  const signature = agents.map((agent) => `${agent.id}:${agent.state}`).join('|');
  if (signature === view.agentsSignature) return;
  view.agentsSignature = signature;
  clearTimeout(view.botsTimer);
  view.botsTimer = setTimeout(askBots, BOTS_SETTLE_MS);
}

function setOpen(on) {
  view.open = on;
  if (on) view.panel = view.zone === 'music' && source() ? 'music' : 'activity';
  $('island').dataset.open = String(on);
  if (on) {
    applyTheme();
    tickTimes();
  } else {
    $('island-list').scrollTop = 0;
  }
  render();
}

function setLayout(layout) {
  view.layout = layout;
  view.shape = '';
  view.notch = layout.notch ? primaryNotch : null;
  const island = $('island');
  if (island.hasAttribute('data-ready')) {
    island.setAttribute('data-docking', '');
    requestAnimationFrame(() => requestAnimationFrame(() => island.removeAttribute('data-docking')));
  }
  island.dataset.edge = layout.edge;
  island.dataset.axis = layout.edge === 'left' || layout.edge === 'right' ? 'vertical' : 'horizontal';
  document.documentElement.toggleAttribute('data-notch', Boolean(view.notch));
  render();
}

function initDrag(island) {
  let press;
  let dragged = false;
  island.addEventListener('pointerdown', (event) => {
    if (press || event.button !== 0) return;
    dragged = false;
    if (event.target.closest('input')) return;
    const handle = event.target.closest('#island-pill, #island-head');
    if (!handle) return;
    handle.setPointerCapture(event.pointerId);
    press = { handle, id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  window.addEventListener('pointermove', (event) => {
    if (!press || event.pointerId !== press.id || press.started) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < START_AFTER_PX) return;
    island.setPointerCapture(event.pointerId);
    island.setAttribute('data-dragging', '');
    press.started = invoke('island_drag', { action: 'start' }).catch(() => {});
  });
  const finish = (event) => {
    if (!press || event.pointerId !== press.id) return;
    const { started } = press;
    press = null;
    if (!started) return;
    island.removeAttribute('data-dragging');
    dragged = event.type === 'pointerup';
    const action = dragged ? 'drop' : 'cancel';
    started.then(() => invoke('island_drag', { action })).catch(() => {});
  };
  island.addEventListener('click', (event) => {
    if (!dragged || event.detail === 0) return;
    dragged = false;
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  island.addEventListener('lostpointercapture', (event) => {
    if (event.target === (press?.started ? island : press?.handle)) finish(event);
  });
}

function onMessage(message) {
  if (message.type === 'usage') {
    view.usage = message.entries;
    render();
    return;
  }
  if (message.type !== 'state') return;
  view.skew = Date.now() - message.now;
  view.overview = message;
  watchBots(message.agents);
  render();
}

function onStorage() {
  if (languageStale()) window.location.reload();
  else {
    applyTheme();
    render();
  }
}

async function start() {
  applyStatic();
  applyTheme();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', onStorage);
  window.addEventListener('storage', onStorage);
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-kai'] });
  new ResizeObserver(([entry]) => $('island-activity').style.setProperty('--list-height', `${Math.round(entry.contentRect.height)}px`)).observe($('island-scroll'));
  document.addEventListener('contextmenu', (event) => event.preventDefault());
  $('island-pill').addEventListener('pointermove', (event) => {
    view.zone = event.target.closest('.island-track') ? 'music' : 'activity';
  });
  initDrag($('island'));
  primaryNotch = await invoke('island_notch').catch(() => null);
  if (primaryNotch) {
    document.documentElement.style.setProperty('--notch-width', `${primaryNotch.width}px`);
    document.documentElement.style.setProperty('--notch-height', `${primaryNotch.height}px`);
  }
  await window.__TAURI__.event.listen(LAYOUT_EVENT, (event) => setLayout(event.payload));
  await window.__TAURI__.event.listen(HOVER_EVENT, (event) => setHover(Boolean(event.payload)));
  await window.__TAURI__.event.listen(MEDIA_EVENT, (event) => onMedia(event.payload));
  await window.__TAURI__.event.listen(VOICE_EVENT, (event) => setVoice(voiceAfter(view.voice, event.payload || {})));
  setLayout(await invoke('island_layout').catch(() => ({ edge: 'top', offset: window.innerWidth / 2, notch: true })));
  window.addEventListener('resize', fit);
  setInterval(() => view.open && tickTimes(), TICK_MS);
  setInterval(tickMedia, TICK_MS);
  setInterval(askBots, BOTS_REFRESH_MS);
  watchSystemUsage(fit);
  await invoke('island_attach', { channel: channel(onMessage) });
  invoke('media_status').then(onMedia).catch(() => {});
  askVoice();
  askBots();
  if (document.fonts) document.fonts.ready.then(fit);
}

start();
