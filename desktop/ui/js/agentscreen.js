import { merge, renderAgent } from './agent.js';
import { AgentMap } from './agentmap.js';
import { CLI, MAP, UI, agentMode, agentPanel, chatCapable, setAgentMode, setAgentPanel } from './agentmode.js';
import { ChatFeed } from './chatfeed.js';
import { ChatView, stateMark } from './chatview.js';
import { $, h, place } from './dom.js';
import { duration } from './format.js';
import { t } from './i18n.js';
import { agents, findAgent, now, state } from './state.js';
import { send } from './transport.js';

const FACTS = [
  ['Task', (sub) => sub.description],
  ['Now', (sub) => (sub.state === 'working' ? sub.activity || t('Working') : null)],
  ['Result', (sub) => (sub.state === 'working' ? null : sub.result)],
];
const LABELS = { Task: t('Task'), Now: t('Now'), Result: t('Result') };

export class AgentScreen {
  constructor({ terminal, connect, link, image }) {
    this.terminal = terminal;
    this.connect = connect;
    this.agent = null;
    this.feed = new ChatFeed({ onChange: () => this.redraw(), agentOf: findAgent });
    this.chat = new ChatView($('chat'), this.feed, { link, image, terminal: () => this.setMode(CLI), changed: () => this.redraw() });
    this.map = new AgentMap({
      conversation: (subagent) => this.openConversation(subagent),
      capable: chatCapable,
      diff: (agent) => send({ type: 'diff', agent: agent.id }),
      tests: (agent) => send({ type: 'tests', agent: agent.id }),
      merge,
    });
  }

  shown() {
    return this.agent === null ? null : findAgent(this.agent);
  }

  inUi() {
    const agent = this.shown();
    return Boolean(agent) && agentMode(agent) === UI;
  }

  mapOpen() {
    return agentPanel() === MAP && document.documentElement.dataset.details !== 'collapsed';
  }

  open(agent, line = null) {
    if (line !== null) setAgentMode(agent, CLI);
    this.agent = agent.id;
    this.map.reset();
    this.follow(agent, line);
  }

  follow(agent, line = null) {
    const ui = agentMode(agent) === UI;
    $('terminal').hidden = ui;
    this.settleFeed(agent);
    if (ui) {
      this.terminal().close();
      this.chat.show(agent);
    } else {
      this.chat.hide();
      this.connect(agent.id, line);
    }
    this.redraw();
    this.focus();
  }

  settleFeed(agent) {
    const ui = agentMode(agent) === UI;
    if (ui || (this.mapOpen() && chatCapable(agent))) this.feed.open(agent.id, { chat: ui });
    else this.feed.close();
  }

  close() {
    this.agent = null;
    this.feed.close();
    this.chat.hide();
    this.terminal().close();
  }

  focus() {
    if (this.inUi()) this.chat.focus();
    else this.terminal().focus();
  }

  setMode(mode) {
    const agent = this.shown();
    if (!agent || agentMode(agent) === mode) return;
    setAgentMode(
      agent,
      mode,
      agents().map((other) => other.id),
    );
    if (mode === CLI) this.feed.openSubagent(null);
    this.follow(agent);
  }

  setPanel(panel) {
    setAgentPanel(panel);
    this.redraw();
  }

  panelMoved() {
    this.redraw();
    this.focus();
  }

  openConversation(subagent) {
    this.setMode(UI);
    if (this.inUi()) this.chat.openSubagent(subagent);
  }

  redraw() {
    const agent = this.shown();
    if (!agent) return;
    this.settleFeed(agent);
    renderAgent(agent, this);
    if (agentMode(agent) === UI) this.chat.render(agent);
  }

  tick(agent) {
    if (this.inUi()) this.chat.tick(agent);
    if (this.mapOpen() || this.feed.sub) renderAgent(agent, this);
  }

  drawMap(host, agent) {
    const info = state.details && state.details.agent === agent.id ? state.details : null;
    this.map.render({ agent, info, subagents: this.feed.agent === agent.id ? this.feed.subagents : [], log: this.feed.log, at: now() });
    place(host, [this.map.node]);
  }

  subagentPanel() {
    const { sub, subagents } = this.feed;
    const view = sub && subagents.find((other) => other.id === sub.id);
    if (!view) return null;
    const time = duration(Math.max(0, (view.endedAt || now()) - view.startedAt));
    const fact = (name, value, tone = '') => h('div', { class: 'sub-fact' }, h('span', { class: 'sub-fact-name' }, name), h('span', { class: `sub-fact-value ${tone}` }, value));
    const facts = FACTS.map(([name, read]) => [name, read(view)])
      .filter(([, value]) => value)
      .map(([name, value]) => fact(LABELS[name], value, name === 'Now' ? 't-accent' : ''));
    const others = this.chat.shownSubagents().filter((other) => other.id !== view.id);
    return [
      h('div', { class: 'sub-title' }, view.role),
      ...facts,
      fact(view.state === 'working' ? t('Running for') : t('Ran for'), time),
      sub.steps ? fact(t('Already did'), sub.steps === 1 ? t('1 step') : t('{count} steps', { count: sub.steps })) : null,
      others.length
        ? h(
            'div',
            { class: 'sub-others' },
            h('span', { class: 'sub-fact-name' }, t('At the same time')),
            ...others.map((other) =>
              h('button', { class: 'sub-other', type: 'button', onclick: () => this.chat.openSubagent(other.id) }, stateMark(other.state), h('span', { class: 'sub-other-role' }, other.role), h('span', { class: 'sub-other-about', title: other.description }, other.description)),
            ),
          )
        : null,
    ].filter(Boolean);
  }
}
