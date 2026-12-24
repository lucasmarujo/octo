import { addEarlier, addPage, dropOldest, emptyLog } from './chat.js';
import { call } from './transport.js';

const TICK_MS = 1000;
const QUIET_TICKS = 3;
const SUBAGENT_TICKS = 2;
const EXPECT_MS = 10_000;
const BUSY = ['working', 'paused'];

export const answerOf = (replies, type) => replies.find((reply) => reply.type === type) || null;
export const problemOf = (replies) => replies.find((reply) => reply.type === 'notice' && reply.tone !== 'info')?.text || null;

export class ChatFeed {
  constructor({ ask = call, onChange, agentOf, visible = () => !document.hidden }) {
    this.request = ask;
    this.onChange = onChange;
    this.agentOf = agentOf;
    this.visible = visible;
    this.agent = null;
    this.timer = 0;
    this.reset();
  }

  reset() {
    this.log = emptyLog();
    this.loaded = false;
    this.subagents = [];
    this.asked = { ask: null, menu: false, mode: null };
    this.sub = null;
    this.ticks = 0;
    this.expecting = 0;
    this.busy = new Set();
    this.lastState = null;
    this.follow = true;
  }

  open(agent, { chat = true } = {}) {
    if (this.agent === agent) {
      this.chat = chat;
      return;
    }
    this.close();
    this.agent = agent;
    this.chat = chat;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  close() {
    clearInterval(this.timer);
    this.timer = 0;
    this.agent = null;
    this.reset();
  }

  expect() {
    this.expecting = Date.now() + EXPECT_MS;
  }

  async once(name, message, use) {
    if (this.busy.has(name) || this.agent === null) return;
    const [agent, busy] = [this.agent, this.busy];
    busy.add(name);
    try {
      const replies = await this.request(message);
      if (this.agent === agent && this.busy === busy) use(replies);
    } catch {
      this.failed = true;
    } finally {
      busy.delete(name);
    }
  }

  tick() {
    const agent = this.agentOf(this.agent);
    if (!agent || !this.visible()) return;
    const changed = agent.state !== this.lastState;
    this.lastState = agent.state;
    const lively = changed || BUSY.includes(agent.state) || Date.now() < this.expecting;
    const due = this.ticks % QUIET_TICKS === 0;
    if (lively || due) this.readChat();
    if (changed || this.ticks % (lively ? SUBAGENT_TICKS : QUIET_TICKS * 2) === 0) this.readSubagents();
    if (this.chat && (lively || due)) this.readAsk();
    if (this.sub && (lively || due || !this.sub.loaded)) this.readSubagent();
    this.ticks += 1;
  }

  readChat() {
    return this.once('chat', { type: 'chat', agent: this.agent, session: this.log.session, from: this.log.next }, (replies) => {
      const page = answerOf(replies, 'chat');
      if (!page) return;
      const before = this.log;
      this.log = addPage(before, page);
      if (this.follow) this.log = dropOldest(this.log);
      const first = !this.loaded;
      this.loaded = true;
      if (first || this.log !== before) this.onChange('chat');
      if (page.next > before.next && !page.reset && page.items.length) this.readMore();
    });
  }

  readMore() {
    queueMicrotask(() => setTimeout(() => this.readChat(), 0));
  }

  readSubagents() {
    return this.once('subagents', { type: 'subagents', agent: this.agent }, (replies) => {
      const answer = answerOf(replies, 'subagents');
      if (!answer || JSON.stringify(answer.subagents) === JSON.stringify(this.subagents)) return;
      this.subagents = answer.subagents;
      this.onChange('subagents');
    });
  }

  readAsk() {
    return this.once('ask', { type: 'ask', agent: this.agent }, (replies) => {
      const answer = answerOf(replies, 'ask');
      if (!answer) return;
      const asked = { ask: answer.ask || null, menu: answer.menu, mode: answer.mode || null };
      if (JSON.stringify(asked) === JSON.stringify(this.asked)) return;
      this.asked = asked;
      this.onChange('ask');
    });
  }

  openSubagent(id) {
    this.busy.delete('subagent');
    this.sub = id === null ? null : { id, log: emptyLog(), steps: 0, loaded: false };
    this.follow = true;
    if (id !== null) this.readSubagent();
  }

  readSubagent() {
    const sub = this.sub;
    return this.once('subagent', { type: 'subagentChat', agent: this.agent, subagent: sub.id, from: sub.log.next }, (replies) => {
      if (this.sub !== sub) return;
      const page = answerOf(replies, 'subagentChat');
      sub.problem = page ? null : problemOf(replies);
      if (page) {
        sub.log = addPage(sub.log, page);
        if (this.follow) sub.log = dropOldest(sub.log);
        sub.steps = page.steps;
      }
      sub.loaded = true;
      this.onChange('subagent');
    });
  }

  earlier() {
    const holder = this.sub || this;
    const { log } = holder;
    if (!log.start || log.session === null && !this.sub) return Promise.resolve(false);
    let added = false;
    return this.once(
      'earlier',
      { type: 'chatBefore', agent: this.agent, session: log.session || '', subagent: this.sub ? this.sub.id : null, before: log.start },
      (replies) => {
        const page = answerOf(replies, 'chatBefore');
        if (!page || (this.sub || this) !== holder) return;
        const next = addEarlier(holder.log, page);
        added = next !== holder.log;
        holder.log = next;
        this.onChange('earlier');
      },
    ).then(() => added);
  }
}
