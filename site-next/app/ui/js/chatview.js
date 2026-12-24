import { activeDevice } from './device.js';
import { closeMenu, menuItem, menuShown, openMenu } from './dialogs.js';
import { elementAt, h, keep, place, svg } from './dom.js';
import { alive, duration, label, shortModel } from './format.js';
import { agentRows, askLabel, askTitle, blocksOf, inline, prose, recentSubagents, stepRows } from './chat.js';
import { problemOf } from './chatfeed.js';
import { hubText, t } from './i18n.js';
import { ICON_CHECK, ICON_CHEVRON_RIGHT, ICON_CLOSE, ICON_LOADER, ICON_MINUS, ICON_PLUS } from './icons.js';
import { holdsMessages, queueFull, queueMessage, queued } from './queue.js';
import { agents, now, state } from './state.js';
import { pastedImage, pathsAsInput } from './termwire.js';
import { toast } from './toast.js';
import { call, invoke, onFileDrop, send } from './transport.js';

const BOTTOM_PX = 48;
const EARLIER_PX = 240;
const MAX_HEIGHT = 200;
const SENT_MS = 15_000;
const SKILLS_TTL_MS = 30_000;
const MAX_SUGGESTIONS = 8;
const MODELS_TTL_MS = 60_000;
const MARKS = { running: ICON_LOADER, working: ICON_LOADER, done: ICON_CHECK, failed: ICON_CLOSE, stopped: ICON_MINUS };
export const MODES = {
  default: t('Asks before it changes'),
  acceptEdits: t('Accepts edits'),
  plan: t('Only plans'),
  auto: t('Decides by itself'),
  bypass: t('Bypass'),
};

export const stateMark = (name) => h('span', { class: `chat-mark ${name}` }, svg(MARKS[name] || ICON_MINUS));

function spanNode(part, openLink) {
  if (part.kind === 'code') return h('code', null, part.text);
  if (part.kind === 'bold') return h('strong', null, ...inline(part.text).map((inner) => spanNode(inner, openLink)));
  if (part.kind === 'link') return h('button', { class: 'chat-link', type: 'button', title: part.url, onclick: () => openLink(part.url) }, part.text);
  return document.createTextNode(part.text);
}

export function richText(text, openLink) {
  const spans = (line) => inline(line).map((part) => spanNode(part, openLink));
  return prose(text).map((part) => {
    if (part.kind === 'code') return h('pre', { class: 'chat-code selectable' }, part.text);
    if (part.kind === 'heading') return h('h4', null, ...spans(part.text));
    if (part.kind === 'rule') return h('hr');
    if (part.kind === 'quote') return h('blockquote', null, ...spans(part.text));
    if (part.kind === 'list') {
      return h('div', { class: 'chat-list' }, ...part.items.map((item) => h('div', { class: 'chat-item', style: `--depth:${Math.min(item.depth, 4)}` }, h('span', { class: 'chat-mark' }, item.mark), h('span', null, ...spans(item.text)))));
    }
    if (part.kind === 'table') {
      const row = (tag, line) => h('tr', null, ...line.map((cell) => h(tag, null, ...spans(cell))));
      return h('div', { class: 'chat-table' }, h('table', null, h('thead', null, row('th', part.head)), h('tbody', null, ...part.rows.map((line) => row('td', line)))));
    }
    return h('p', null, ...part.lines.flatMap((line, index) => (index ? [h('br'), ...spans(line)] : spans(line))));
  });
}

function diffLine(line, width) {
  const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
  const at = line.at === null ? '' : `${String(line.at).padStart(width)} `;
  return h('div', { class: `chat-diff ${line.kind}` }, `${at}${sign} ${line.text}`);
}

function rowBody(row) {
  if (row.lines && row.lines.length && row.state !== 'failed') {
    const width = Math.max(...row.lines.map((line) => String(line.at ?? '').length));
    return h('div', { class: 'chat-body selectable' }, ...row.lines.map((line) => diffLine(line, width)));
  }
  const lines = row.plan || row.output;
  if (!lines.length) return null;
  return h('div', { class: `chat-body selectable${row.state === 'failed' ? ' failed' : ''}` }, h('pre', null, lines.join('\n')));
}

export class ChatView {
  constructor(host, feed, handlers) {
    this.host = host;
    this.feed = feed;
    this.handlers = handlers;
    this.open = new Map();
    this.nodes = new Map();
    this.drafts = new Map();
    this.sent = null;
    this.agent = null;
    this.answering = null;
    this.skills = new Map();
    this.suggested = 0;
    this.build();
  }

  build() {
    this.tabs = h('div', { class: 'chat-tabs', role: 'tablist', hidden: true });
    this.stream = h('div', { class: 'chat-stream' });
    this.scroller = h('div', { class: 'chat-scroll' }, this.stream);
    this.live = h('button', { class: 'term-live', type: 'button', hidden: true, onclick: () => this.toBottom() }, t('Back to live ↓'));
    this.input = h('textarea', { class: 'chat-input', rows: '1', spellcheck: 'false', 'aria-label': t('Message to the agent') });
    this.palette = h('div', { class: 'palette chat-palette', role: 'listbox', hidden: true });
    this.queue = h('div', { class: 'chat-queue', hidden: true });
    this.attach = h('button', { class: 'chat-tool icon', type: 'button', title: t('Attach files'), 'aria-label': t('Attach files'), onclick: () => this.pickFiles() }, svg(ICON_PLUS));
    this.model = h('button', { class: 'chat-tool', type: 'button', 'aria-haspopup': 'menu', onclick: (event) => this.modelMenu(event) });
    this.mode = h('button', { class: 'chat-tool', type: 'button', title: t('Change what it may do without asking'), onclick: () => this.nextMode() });
    this.hint = h('button', { class: 'chat-hint', type: 'button', onclick: () => this.slash() }, t('/ commands'));
    this.submit = h('button', { class: 'chat-send', type: 'submit' }, t('Send'));
    this.form = h('form', { class: 'chat-composer', autocomplete: 'off' }, this.palette, this.queue, this.input, h('div', { class: 'chat-tools' }, this.attach, this.model, this.mode, this.hint, this.submit));
    this.foot = h('div', { class: 'chat-foot' }, this.form);
    this.host.replaceChildren(this.tabs, this.scroller, this.live, this.foot);
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.send();
    });
    this.input.addEventListener('input', () => {
      this.drafts.set(this.agent, this.input.value);
      this.suggested = 0;
      this.grow();
      this.suggest();
    });
    this.input.addEventListener('keydown', (event) => this.onKey(event));
    this.input.addEventListener('paste', (event) => this.onPaste(event));
    this.scroller.addEventListener('scroll', () => this.onScroll(), { passive: true });
    onFileDrop((drop) => {
      const over = drop.type !== 'leave' && this.agent !== null && !activeDevice() && this.host.contains(elementAt(drop.position));
      this.form.classList.toggle('dropping', over && drop.type !== 'drop');
      if (over && drop.type === 'drop') this.typePaths(drop.paths);
    });
  }

  show(agent) {
    if (this.agent !== agent.id) {
      this.agent = agent.id;
      this.nodes.clear();
      this.open.clear();
      this.sent = null;
      this.answering = null;
      this.input.value = this.drafts.get(agent.id) || '';
      this.palette.hidden = true;
      this.pinned = true;
      this.live.hidden = true;
      this.signature = null;
    }
    this.host.hidden = false;
    this.render(agent);
    this.grow();
  }

  hide() {
    this.agent = null;
    this.host.hidden = true;
    this.nodes.clear();
    this.stream.replaceChildren();
  }

  focus() {
    if (!this.feed.sub) this.input.focus();
  }

  current() {
    return agents().find((agent) => agent.id === this.agent) || null;
  }

  openSubagent(id) {
    this.feed.openSubagent(id);
    this.pinned = true;
    this.live.hidden = true;
    this.feed.follow = true;
    this.nodes.clear();
    this.stream.replaceChildren();
    const agent = this.current();
    if (agent) this.render(agent);
    this.handlers.changed();
    if (id === null) this.focus();
  }

  atBottom() {
    return this.scroller.scrollHeight - this.scroller.scrollTop - this.scroller.clientHeight < BOTTOM_PX;
  }

  toBottom() {
    this.pinned = true;
    this.scroller.scrollTop = this.scroller.scrollHeight;
    this.live.hidden = true;
  }

  onScroll() {
    this.pinned = this.atBottom();
    this.feed.follow = this.pinned;
    this.live.hidden = this.pinned;
    if (this.scroller.scrollTop < EARLIER_PX) this.loadEarlier();
  }

  loadEarlier() {
    const { log } = this.feed.sub || this.feed;
    if (!log.start || this.loading || !this.feed.loaded) return;
    this.loading = true;
    const height = this.scroller.scrollHeight;
    const top = this.scroller.scrollTop;
    this.feed
      .earlier()
      .then((added) => {
        if (added) this.scroller.scrollTop = top + (this.scroller.scrollHeight - height);
      })
      .finally(() => {
        this.loading = false;
      });
  }

  render(agent) {
    if (this.agent === null || agent.id !== this.agent) return;
    this.renderTabs();
    this.renderStream(agent);
    this.renderFoot(agent);
    if (this.pinned && !this.loading) this.scroller.scrollTop = this.scroller.scrollHeight;
  }

  tick(agent) {
    if (this.agent !== agent.id) return;
    this.render(agent);
  }

  shownSubagents() {
    const { sub, subagents, log } = this.feed;
    const recent = recentSubagents(subagents, this.current(), log);
    return subagents.filter((known) => known.id === sub?.id || recent.includes(known));
  }

  renderTabs() {
    const shown = this.shownSubagents();
    const opened = this.feed.sub ? this.feed.sub.id : null;
    const signature = JSON.stringify([opened, shown.map((sub) => [sub.id, sub.role, sub.state])]);
    if (this.tabs.dataset.signature === signature) return;
    this.tabs.dataset.signature = signature;
    this.tabs.hidden = !shown.length;
    const tab = (id, text, mark) =>
      h('button', { class: 'chat-tab', type: 'button', role: 'tab', 'aria-selected': String(opened === id), onclick: () => opened !== id && this.openSubagent(id) }, mark, h('span', null, text));
    this.tabs.replaceChildren(tab(null, t('Main'), null), ...shown.map((sub) => tab(sub.id, sub.role, stateMark(sub.state))));
    this.tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  renderStream(agent) {
    const { sub } = this.feed;
    const log = (sub || this.feed).log;
    const blocks = this.blocks(log);
    const nodes = [];
    if (log.start) nodes.push(keep(this.nodes, 'earlier', 'earlier', () => h('button', { class: 'chat-earlier', type: 'button', onclick: () => this.loadEarlier() }, t('Load earlier messages'))));
    blocks.forEach((block, index) => nodes.push(this.blockNode(block, sub && index === 0 && !log.start)));
    if (!blocks.length) nodes.push(this.emptyNode(sub));
    const pending = !sub && this.pendingText(blocks);
    if (pending) nodes.push(h('div', { class: 'chat-user pending' }, h('div', { class: 'chat-bubble' }, pending)));
    if (!sub) nodes.push(...this.askNodes(agent));
    const working = this.workingNode(agent, sub);
    if (working) nodes.push(working);
    place(this.stream, nodes);
    if (this.nodes.size > nodes.length * 3 + 60) {
      const used = new Set(nodes);
      for (const [key, entry] of this.nodes) if (!used.has(entry.node)) this.nodes.delete(key);
    }
  }

  blocks(log) {
    if (this.folded?.log !== log) this.folded = { log, blocks: blocksOf(log) };
    return this.folded.blocks;
  }

  emptyNode(sub) {
    const loaded = sub ? sub.loaded : this.feed.loaded;
    const text = !loaded ? t('Reading the conversation…') : sub?.problem ? hubText(sub.problem) : t('Nothing said yet.');
    return keep(this.nodes, 'empty', text, () => h('div', { class: 'chat-empty' }, text));
  }

  pendingText(blocks) {
    if (!this.sent) return null;
    const said = blocks.findLast((block) => block.type === 'user');
    if ((said && said.key !== this.sent.after && said.text.trim() === this.sent.text) || Date.now() - this.sent.at > SENT_MS) {
      this.sent = null;
      return null;
    }
    return this.sent.text;
  }

  blockNode(block, request) {
    const link = (url) => this.handlers.link(url);
    if (block.type === 'user') {
      return keep(this.nodes, block.key, `${request}`, () =>
        h('div', { class: 'chat-user' }, h('div', { class: 'chat-bubble selectable' }, ...richText(block.text, link)), request ? h('span', { class: 'chat-from' }, t('Request from the main agent')) : null),
      );
    }
    if (block.type === 'interrupted') return keep(this.nodes, block.key, '', () => h('div', { class: 'chat-note-line' }, t('You interrupted it here.')));
    if (block.type === 'text') return keep(this.nodes, block.key, '', () => h('div', { class: 'chat-text selectable' }, ...richText(block.text, link)));
    if (block.type === 'agents') return this.agentsNode(block);
    const settled = block.steps.filter((step) => step.outcome).length;
    const opened = block.steps.filter((step) => this.isOpen(step.id)).map((step) => step.id);
    return keep(this.nodes, block.key, `${block.steps.length} ${settled} ${opened}`, () => h('div', { class: 'chat-card' }, ...stepRows(block.steps).map((row) => this.rowNode(row))));
  }

  isOpen(key) {
    return this.open.get(key) ?? false;
  }

  rowNode(row) {
    const body = rowBody(row);
    const open = Boolean(body) && this.isOpen(row.key);
    const counts = row.plus || row.minus ? [h('span', { class: 'chat-aside t-green' }, `+${row.plus}`), h('span', { class: 'chat-aside t-red' }, `−${row.minus}`)] : [];
    return h(
      'div',
      { class: 'chat-step' },
      h(
        'button',
        {
          class: 'chat-row',
          type: 'button',
          disabled: !body,
          'aria-expanded': body ? String(open) : null,
          onclick: () => {
            this.open.set(row.key, !open);
            this.pinned = false;
            const agent = this.current();
            if (agent) this.render(agent);
            this.onScroll();
          },
        },
        stateMark(row.state),
        h('span', { class: 'chat-verb' }, row.title),
        h('span', { class: 'chat-note', title: row.note }, row.note),
        row.aside ? h('span', { class: 'chat-aside' }, row.aside) : null,
        row.took ? h('span', { class: 'chat-aside' }, duration(row.took)) : null,
        ...counts,
        body ? h('span', { class: 'chat-chevron' }, svg(ICON_CHEVRON_RIGHT)) : null,
      ),
      open ? body : null,
    );
  }

  agentsNode(block) {
    const rows = agentRows(block.steps, this.feed.subagents);
    const at = now();
    const clock = (row) => (row.startedAt ? duration(Math.max(0, (row.endedAt || at) - row.startedAt)) : '');
    return keep(this.nodes, block.key, JSON.stringify(rows.map((row) => [row, clock(row)])), () =>
      h(
        'div',
        { class: 'chat-card subagents-card' },
        ...rows.map((row) =>
          h(
            'button',
            { class: `chat-agent ${row.state}`, type: 'button', disabled: !row.id, title: row.id ? t('Open the conversation of {name}', { name: row.role }) : '', onclick: () => this.openSubagent(row.id) },
            stateMark(row.state),
            h('span', { class: 'chat-agent-role', title: row.role }, row.role),
            h('span', { class: 'chat-agent-about', title: row.description }, row.description),
            h('span', { class: 'chat-agent-now', title: row.activity }, row.activity),
            h('span', { class: 'chat-agent-time' }, clock(row)),
            h('span', { class: 'chat-chevron' }, svg(ICON_CHEVRON_RIGHT)),
          ),
        ),
      ),
    );
  }

  askNodes(agent) {
    const { ask, menu } = this.feed.asked;
    if (!alive(agent)) return [];
    if (!ask && menu) return [this.menuNode()];
    if (!ask) return [];
    const waited = agent.state === 'paused' && agent.stateSince ? duration(now() - agent.stateSince) : '';
    const answering = this.answering === ask.id;
    return [keep(this.nodes, 'ask', JSON.stringify([ask, waited, answering]), () => this.askNode(agent, ask, waited, answering))];
  }

  askNode(agent, ask, waited, answering) {
    const lines = ask.body || [];
    const changes = ask.insertions || ask.deletions;
    const command = ask.tool === 'Bash' && lines.length ? lines.join('\n') : ask.detail;
    const context = ask.detail ? [] : ask.context;
    const plain = ask.options.some((option) => option.description) || ask.options.length > 3 || !ask.tool || ask.tool === 'AskUserQuestion';
    const box = [
      command ? h('pre', { class: 'chat-ask-command' }, command) : null,
      ...context.map((line) => h('span', { class: 'chat-ask-line' }, line)),
      changes ? h('div', { class: 'chat-ask-diff' }, ...lines.slice(0, 16).map((line) => diffLine({ at: null, kind: line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'same', text: line.replace(/^[+-] /, '') }, 0))) : null,
      ask.tool === 'Bash' ? h('span', { class: 'chat-ask-where' }, t('In folder {name}', { name: agent.project || agent.cwd })) : null,
    ].filter(Boolean);
    const allow = ask.options.find((option) => option.role === 'allow');
    const option = (choice) =>
      h(
        'button',
        { class: `chat-option${choice === allow ? ' allow' : ''}${plain ? ' wide' : ''}`, type: 'button', disabled: answering, title: choice.label, onclick: () => (choice.role === 'write' ? this.input.focus() : this.answer(ask, choice.key, null)) },
        h('span', null, askLabel(choice, ask)),
        choice.description ? h('span', { class: 'chat-option-about' }, choice.description) : null,
      );
    return h(
      'section',
      { class: 'chat-ask', 'aria-live': 'polite' },
      h('div', { class: 'chat-ask-head' }, h('span', { class: 'chat-ask-title' }, askTitle(ask)), h('span', { class: 'chat-ask-time' }, waited)),
      box.length ? h('div', { class: 'chat-ask-box selectable' }, ...box) : null,
      h('div', { class: `chat-options${plain ? ' wide' : ''}` }, ...ask.options.map(option)),
    );
  }

  menuNode() {
    return keep(this.nodes, 'menu', 'menu', () =>
      h(
        'section',
        { class: 'chat-ask' },
        h('div', { class: 'chat-ask-head' }, h('span', { class: 'chat-ask-title' }, t('It opened a menu that only shows in the terminal'))),
        h('span', { class: 'chat-ask-where' }, t('Answer it there. This chat continues where it was.')),
        h('div', { class: 'chat-options' }, h('button', { class: 'chat-option allow', type: 'button', onclick: () => this.handlers.terminal() }, t('Open the CLI'))),
      ),
    );
  }

  workingNode(agent, sub) {
    if (sub) {
      const view = this.feed.subagents.find((other) => other.id === sub.id);
      if (!view || view.state !== 'working') return null;
      const text = `${view.activity || t('Working')} · ${duration(now() - view.startedAt)}`;
      return h('div', { class: 'chat-working' }, stateMark('working'), h('span', { class: 'chat-working-text' }, text));
    }
    if (agent.state !== 'working' && !agent.starting) return null;
    const waiting = this.feed.subagents.filter((other) => other.state === 'working').length;
    const time = duration(now() - (agent.turnStarted || agent.stateSince || now()));
    const what = agent.starting ? t('Starting…') : waiting ? t('Waiting for {count} subagents', { count: waiting }) : t('Working');
    const text = agent.starting ? what : `${waiting === 1 ? t('Waiting for 1 subagent') : what} · ${time}`;
    const node = keep(this.nodes, 'working', 'working', () =>
      h('div', { class: 'chat-working' }, stateMark('working'), h('span', { class: 'chat-working-text' }), h('button', { class: 'chat-interrupt', type: 'button', onclick: () => this.interrupt() }, t('Interrupt'))),
    );
    node.children[1].textContent = text;
    node.children[2].hidden = agent.starting;
    return node;
  }

  renderFoot(agent) {
    const { sub } = this.feed;
    if (sub) {
      const view = this.feed.subagents.find((other) => other.id === sub.id);
      const name = view ? view.role : t('Subagent');
      place(this.foot, [
        keep(this.nodes, 'readonly', name, () =>
          h('div', { class: 'chat-readonly' }, h('span', null, t('Here you follow {name}. To ask for something, talk to the main one.', { name })), h('button', { class: 'chat-interrupt', type: 'button', onclick: () => this.openSubagent(null) }, t('Back to main'))),
        ),
      ]);
      return;
    }
    place(this.foot, [this.form]);
    const live = alive(agent);
    const { ask, menu, mode } = this.feed.asked;
    const busy = holdsMessages(agent);
    this.input.disabled = !live;
    this.submit.disabled = !live;
    this.attach.disabled = !live;
    this.input.placeholder = !live
      ? t('This agent stopped. Restart it to continue the conversation.')
      : ask
        ? t('Or say what to do differently.')
        : menu
          ? t('A menu is open in the terminal.')
          : busy
            ? t('Send something. It waits in the queue until the turn ends.')
            : t('Send something.');
    this.model.textContent = shortModel(agent.model) || label(agent.kind);
    this.model.disabled = !live || busy;
    this.mode.hidden = !mode;
    this.mode.textContent = MODES[mode] || mode || '';
    this.mode.disabled = Boolean(ask) || menu;
    this.renderQueue(agent);
  }

  renderQueue(agent) {
    const list = queued(agent);
    const signature = JSON.stringify([agent.id, list]);
    if (this.queue.dataset.signature === signature) return;
    this.queue.dataset.signature = signature;
    this.queue.hidden = !list.length;
    this.queue.replaceChildren(
      ...list.map((item) =>
        h(
          'div',
          { class: 'chat-queued' },
          h('span', { class: 'chat-queued-mark' }, t('In the queue')),
          h('span', { class: 'chat-queued-text', title: item.text }, item.text),
          h('button', { class: 'link-button small', type: 'button', onclick: () => send({ type: 'queueSendNow', agent: agent.id, id: item.id }) }, t('Send now')),
          h('button', { class: 'chat-queued-remove', type: 'button', 'aria-label': t('Remove from the queue'), onclick: () => send({ type: 'queueRemove', agent: agent.id, id: item.id }) }, svg(ICON_CLOSE)),
        ),
      ),
    );
  }

  grow() {
    this.input.style.height = 'auto';
    this.input.style.height = `${Math.min(this.input.scrollHeight, MAX_HEIGHT)}px`;
    this.input.style.overflowY = this.input.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
    if (this.pinned) this.scroller.scrollTop = this.scroller.scrollHeight;
  }

  clear(agent, text) {
    if (this.drafts.get(agent) === text || this.input.value === text) this.drafts.delete(agent);
    if (this.agent !== agent || this.input.value !== text) return;
    this.input.value = '';
    this.grow();
  }

  restore(agent, text) {
    if (!this.drafts.get(agent)) this.drafts.set(agent, text);
    if (this.agent !== agent || this.input.value) return;
    this.input.value = text;
    this.grow();
  }

  async send() {
    const agent = this.current();
    const text = this.input.value.trim();
    if (!agent || !text || this.input.disabled) return;
    const { ask, menu } = this.feed.asked;
    if (ask) {
      this.clear(agent.id, this.input.value);
      if (!(await this.answer(ask, null, text))) this.restore(agent.id, text);
      return;
    }
    if (menu) {
      toast(t('A menu is open in the terminal.'), 'warn');
      return;
    }
    const message = queueMessage(agent, text);
    if (!message) {
      toast(queueFull(agent) ? t('The queue of this agent is full.') : t('That message is too long.'), 'warn');
      return;
    }
    const raw = this.input.value;
    this.clear(agent.id, raw);
    this.palette.hidden = true;
    this.feed.expect();
    if (message.now) this.sent = { text, at: Date.now(), after: this.blocks(this.feed.log).findLast((block) => block.type === 'user')?.key };
    this.pinned = true;
    this.render(agent);
    const problem = await call(message).then(problemOf, String);
    if (!problem) return;
    this.sent = null;
    this.restore(agent.id, raw);
    toast(hubText(problem), 'warn');
  }

  async answer(ask, option, text) {
    const agent = this.agent;
    this.answering = ask.id;
    this.feed.expect();
    const redraw = () => {
      const shown = this.current();
      if (shown) this.render(shown);
    };
    redraw();
    const problem = await call({ type: 'answerAsk', agent, ask: ask.id, option, text }).then(problemOf, String);
    if (this.answering === ask.id) this.answering = null;
    if (this.agent === agent) this.feed.readAsk();
    redraw();
    if (problem) toast(hubText(problem), 'warn');
    return !problem;
  }

  interrupt() {
    this.feed.expect();
    send({ type: 'interrupt', agent: this.agent });
  }

  nextMode() {
    call({ type: 'nextMode', agent: this.agent })
      .then((replies) => {
        const problem = problemOf(replies);
        if (problem) toast(hubText(problem), 'warn');
        this.feed.expect();
        this.feed.readAsk();
      })
      .catch((error) => toast(String(error), 'warn'));
  }

  async modelMenu(event) {
    event.stopPropagation();
    if (menuShown()) return closeMenu();
    const agent = this.current();
    if (!agent) return undefined;
    const known = state.models[agent.kind];
    if (!known || Date.now() - known.at > MODELS_TTL_MS) {
      const replies = await call({ type: 'models', kind: agent.kind }).catch(() => []);
      const heard = replies.find((reply) => reply.type === 'models');
      if (heard) state.models[agent.kind] = { list: heard.models, at: Date.now() };
    }
    if (this.agent !== agent.id) return undefined;
    if (agent.kind !== 'claude') return this.command('/model');
    const list = state.models[agent.kind]?.list || [];
    if (!list.length) return this.command('/model');
    return openMenu(this.model, list.map((model) => menuItem(model.name, () => this.command(`/model ${model.id}`))), true);
  }

  async command(text) {
    const agent = this.current();
    const message = agent && queueMessage(agent, text);
    if (!message) return;
    this.feed.expect();
    const problem = await call(message).then(problemOf, String);
    if (problem) toast(hubText(problem), 'warn');
  }

  slash() {
    if (!this.input.value.startsWith('/')) this.input.value = `/${this.input.value}`;
    this.input.focus();
    this.suggest();
  }

  typedWord() {
    const text = this.input.value;
    return text.startsWith('/') && !/\s/.test(text) ? text : null;
  }

  async suggest() {
    const agent = this.current();
    const word = this.typedWord();
    if (!agent || word === null) {
      this.palette.hidden = true;
      return;
    }
    const key = `${agent.kind} ${agent.cwd}`;
    const known = this.skills.get(key);
    if (!known || Date.now() - known.at > SKILLS_TTL_MS) {
      this.skills.set(key, { at: Date.now(), names: known ? known.names : [] });
      const replies = await call({ type: 'skills', kind: agent.kind, cwd: agent.cwd }).catch(() => []);
      const heard = replies.find((reply) => reply.type === 'skills');
      if (heard) this.skills.set(key, { at: Date.now(), names: heard.skills.map((skill) => skill.name) });
      if (this.agent === agent.id) this.suggest();
      return;
    }
    const native = agent.kind === 'claude' ? ['/clear', '/compact', '/model', '/usage'] : ['/compact', '/model', '/new', '/status'];
    this.choices = [...native, ...known.names.map((name) => `/${name}`)].filter((name) => name.startsWith(word) && name !== word).slice(0, MAX_SUGGESTIONS);
    this.suggested = Math.min(this.suggested, Math.max(this.choices.length - 1, 0));
    this.palette.hidden = !this.choices.length;
    this.palette.replaceChildren(
      ...this.choices.map((name, index) =>
        h(
          'button',
          { class: `palette-item${index === this.suggested ? ' active' : ''}`, type: 'button', role: 'option', 'aria-selected': String(index === this.suggested), onmousedown: (event) => event.preventDefault(), onclick: () => this.accept(name) },
          h('span', { class: 'palette-usage' }, name),
        ),
      ),
    );
  }

  accept(name) {
    this.input.value = `${name} `;
    this.drafts.set(this.agent, this.input.value);
    this.palette.hidden = true;
    this.input.focus();
  }

  onKey(event) {
    if (event.isComposing) return;
    const choosing = !this.palette.hidden && this.choices?.length;
    if (choosing && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      this.suggested = (this.suggested + (event.key === 'ArrowDown' ? 1 : -1) + this.choices.length) % this.choices.length;
      this.suggest();
    } else if (choosing && event.key === 'Tab') {
      event.preventDefault();
      this.accept(this.choices[this.suggested]);
    } else if (event.key === 'Escape') {
      if (choosing) this.palette.hidden = true;
      else if (this.current()?.state === 'working') this.interrupt();
      else return;
      event.preventDefault();
    } else if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      this.send();
    }
  }

  typePaths(paths) {
    const text = pathsAsInput(paths);
    if (!text || this.input.disabled) return;
    const gap = this.input.value && !/\s$/.test(this.input.value) ? ' ' : '';
    this.input.setRangeText(`${gap}${text}`, this.input.selectionStart, this.input.selectionEnd, 'end');
    this.drafts.set(this.agent, this.input.value);
    this.input.focus();
    this.grow();
  }

  onPaste(event) {
    const image = pastedImage(event.clipboardData);
    if (!image) return;
    event.preventDefault();
    if (activeDevice()) {
      toast(t('Pasting an image only works on this computer for now.'), 'info');
      return;
    }
    const agent = this.agent;
    image
      .arrayBuffer()
      .then((buffer) => this.handlers.image(new Uint8Array(buffer)))
      .then((path) => path && agent === this.agent && this.typePaths([path]));
  }

  pickFiles() {
    if (activeDevice()) {
      toast(t('Attaching files only works on this computer for now.'), 'info');
      return;
    }
    const agent = this.agent;
    invoke('pick_files')
      .then((paths) => agent === this.agent && this.typePaths(paths))
      .catch((error) => toast(t('could not choose the files: {error}', { error: String(error) }), 'error'));
  }
}
