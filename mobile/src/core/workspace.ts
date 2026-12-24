import { alive, holdsMessages, waiting } from './agents';
import type { Question, Reply } from './asking';
import { questionFrom, questionOf } from './asking';
import type { Block } from './chat';
import { chatCapable, fold, prepend, talkCapable } from './chat';
import type { DevicePrefs } from './devices';
import type { Buzz } from './haptics';
import type { DeviceLink } from './link';
import model from './model';
import { Orchestrator } from './orchestrator';
import type { AgentKind, AgentView, AskMsg, BridgeMsg, ChatBeforeMsg, ChatMsg, DiffMsg, FolderMadeMsg, FolderSearchMsg, FoldersMsg, Overview, PhoneMsg, ProfileSummary, Run, ScreenMsg, StartMsg, SubagentChatMsg, SubagentsMsg, SubagentView, Tone } from './protocol';
import { Store } from './store';
import type { Opener } from './uploads';
import { Uploads } from './uploads';

export const TERM_FONT = 12;
export const TERM_MIN = 6;
export const TERM_MAX = 15;
export const TERM_LINE = 1.2;
export const TERM_PAD = 6;
export const MIN_ROWS = 8;
export const MIN_COLS = 20;
const PEEK_ROWS = 18;
const PENDING_MS = 6000;
const ANSWER_MS = 240;
const UNANSWERED_MS = 6000;
const ASK_AFTER_MS = 250;
const HELPERS_EVERY_MS = 4000;
const QUIET_SIZE: TermSize = { rows: 24, cols: 80 };
const ATTACHED_HEADING = 'Attached files:';
const SCROLL_EVERY_MS = 40;
export const CHAT_EVERY_MS = 1500;
const INTERRUPT = '\x1b';
const ENTER = '\r';
const FALLBACK_DIR = '~';
const FALLBACK_KIND: AgentKind = 'terminal';
const PREFERRED_KIND: AgentKind = 'claude';

export type TermSize = {
  rows: number;
  cols: number;
};

export type ScreenState = {
  rows: Run[][];
  cols: number;
  cursor: [row: number, col: number] | null;
  scroll: number;
};

export type ChatState = {
  agent: number;
  session: string | null;
  start: number;
  next: number;
  blocks: Block[];
  heard: boolean;
  earlier: boolean;
};

export type HelpersState = {
  agent: number;
  list: SubagentView[];
  heard: boolean;
};

export type HelperChat = {
  agent: number;
  helper: string;
  start: number;
  next: number;
  steps: number;
  blocks: Block[];
  heard: boolean;
  earlier: boolean;
};

export type Approval = {
  question: Question;
  answered: boolean;
};

export type WorkspaceState = {
  filter: string | null;
  savedView: number | null;
  agent: number | null;
  where: string | null;
  questions: ReadonlyMap<number, Question>;
  answered: ReadonlyMap<number, number>;
  approval: Approval | null;
  menu: boolean;
};

export type Effects = {
  toast(text: string, tone: Tone, title?: string): void;
  buzz(kind: Buzz): void;
  diff(message: DiffMsg): void;
  prefs(): DevicePrefs;
  reduced(): boolean;
  open: Opener;
};

export type FolderNews = FoldersMsg | FolderSearchMsg | FolderMadeMsg;

type Pending = {
  agent: number;
  key: string;
  label: string;
  at: number;
};

const NO_RUNS: Run[] = [];

export class Workspace {
  readonly store: Store<WorkspaceState>;
  readonly screen = new Store<ScreenState | null>(null);
  readonly chat = new Store<ChatState | null>(null);
  readonly helpers = new Store<HelpersState | null>(null);
  readonly helper = new Store<HelperChat | null>(null);
  readonly octo: Orchestrator;
  readonly uploads: Uploads;
  private chatTimer: ReturnType<typeof setInterval> | null = null;
  private helperTimer: ReturnType<typeof setInterval> | null = null;
  private askTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly unanswered = new Map<number, ReturnType<typeof setTimeout>>();
  private helpersAt = 0;
  private helpersKey = '';
  private wanted: TermSize | null = null;
  private opened = false;
  private peekKey = '';
  private pending: Pending | null = null;
  private approvalSig = '';
  private answeredSig = '';
  private answerTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollLines = 0;
  private folders: ((news: FolderNews) => void) | null = null;
  private folderSeq = 0;
  private readonly unlisten: () => void;

  constructor(readonly link: DeviceLink, private readonly effects: Effects) {
    this.octo = new Orchestrator(link);
    this.uploads = new Uploads(link, effects.open);
    this.store = new Store<WorkspaceState>({
      filter: null,
      savedView: null,
      agent: null,
      where: null,
      questions: new Map(),
      answered: new Map(),
      approval: null,
      menu: false,
    });
    this.unlisten = link.listen(message => this.hear(message));
    this.syncPeek();
    this.octo.ask();
  }

  dispose(): void {
    this.unlisten();
    if (this.answerTimer) clearTimeout(this.answerTimer);
    if (this.scrollTimer) clearTimeout(this.scrollTimer);
    if (this.askTimer) clearTimeout(this.askTimer);
    this.unanswered.forEach(timer => clearTimeout(timer));
    this.unanswered.clear();
    this.stopChat();
    this.leaveHelper();
    this.uploads.dispose();
    if (this.store.get().agent !== null) this.link.send({ type: 'close' });
    this.folders = null;
  }

  overview(): Overview | null {
    return this.link.store.get().overview;
  }

  agents(): AgentView[] {
    const overview = this.overview();
    return overview ? overview.agents : [];
  }

  inSession(): AgentView[] {
    const filter = this.store.get().filter;
    return filter === null ? this.agents() : this.agents().filter(agent => agent.session === filter);
  }

  findAgent(id: number | null): AgentView | null {
    return this.agents().find(agent => agent.id === id) || null;
  }

  currentWho(): AgentKind {
    const overview = this.overview();
    const kinds = overview ? overview.kinds : [];
    const chosen = this.effects.prefs().who;
    if (chosen && kinds.includes(chosen)) return chosen;
    return kinds.includes(PREFERRED_KIND) ? PREFERRED_KIND : kinds[0] || FALLBACK_KIND;
  }

  currentProfile(): ProfileSummary | null {
    const overview = this.overview();
    const chosen = this.effects.prefs().profile;
    const who = this.currentWho();
    return (overview && overview.profiles && overview.profiles.find(profile => profile.id === chosen && profile.agent === who)) || null;
  }

  currentSession(): string {
    const overview = this.overview();
    return this.store.get().filter || (overview ? overview.session : '');
  }

  currentWhere(): string {
    const state = this.store.get();
    if (state.where) return state.where;
    const overview = this.overview();
    if (!overview) return FALLBACK_DIR;
    return overview.dirs[this.currentSession()] || overview.whereDir || FALLBACK_DIR;
  }

  send(message: PhoneMsg): void {
    this.link.send(message);
  }

  pickSession(name: string | null): void {
    if (name === this.store.get().filter) return;
    this.store.patch({ filter: name, where: null });
    this.syncPeek();
  }

  pickView(id: number): void {
    this.store.update(state => ({ ...state, savedView: state.savedView === id ? null : id }));
  }

  newSession(name: string): void {
    this.link.send({ type: 'session', name });
    this.store.patch({ filter: name, where: null });
  }

  setWhere(path: string): void {
    this.store.patch({ where: path });
  }

  openAgent(id: number): void {
    if (this.store.get().agent === id) return;
    this.screen.set(null);
    this.approvalSig = '';
    this.answeredSig = '';
    this.opened = false;
    this.pending = null;
    this.store.patch({ agent: id, approval: null, menu: false });
    this.startChat(id);
    this.helpers.set({ agent: id, list: this.findAgent(id)?.subagents || [], heard: false });
    this.askHelpers();
    this.askSoon();
  }

  leaveAgent(id?: number): void {
    const open = this.store.get().agent;
    if (open === null || (id !== undefined && id !== open)) return;
    this.link.send({ type: 'close' });
    this.screen.set(null);
    this.stopChat();
    this.helpers.set(null);
    this.uploads.clear();
    this.opened = false;
    this.store.patch({ agent: null, approval: null, menu: false });
    this.syncPeek();
  }

  openHelper(agent: number, helper: string): void {
    this.leaveHelper();
    this.helper.set({ agent, helper, start: 0, next: 0, steps: 0, blocks: [], heard: false, earlier: false });
    this.askHelper();
    this.helperTimer = setInterval(() => this.askHelper(), CHAT_EVERY_MS);
  }

  leaveHelper(): void {
    if (this.helperTimer) clearInterval(this.helperTimer);
    this.helperTimer = null;
    this.helper.set(null);
  }

  earlier(): void {
    const chat = this.chat.get();
    if (!chat || !chat.session || !chat.start || chat.earlier || this.link.store.get().phase !== 'live') return;
    this.chat.set({ ...chat, earlier: true });
    this.link.send({ type: 'chatBefore', agent: chat.agent, session: chat.session, before: chat.start });
  }

  earlierHelper(): void {
    const chat = this.helper.get();
    if (!chat || !chat.start || chat.earlier || this.link.store.get().phase !== 'live') return;
    this.helper.set({ ...chat, earlier: true });
    this.link.send({ type: 'chatBefore', agent: chat.agent, session: '', subagent: chat.helper, before: chat.start });
  }

  fit(size: TermSize): void {
    const state = this.store.get();
    if (state.agent === null) return;
    const changed = !this.wanted || size.rows !== this.wanted.rows || size.cols !== this.wanted.cols;
    this.wanted = size;
    if (!this.opened) {
      this.opened = true;
      this.link.send({ type: 'open', agent: state.agent, rows: size.rows, cols: size.cols });
    } else if (changed) {
      this.link.send({ type: 'size', rows: size.rows, cols: size.cols });
    }
  }

  refit(): void {
    if (this.wanted && this.opened) this.link.send({ type: 'size', rows: this.wanted.rows, cols: this.wanted.cols });
  }

  interrupt(): void {
    const agent = this.store.get().agent;
    if (agent !== null && talkCapable(this.link.version)) this.link.send({ type: 'interrupt', agent });
    else this.link.send({ type: 'keys', data: INTERRUPT });
    this.effects.buzz('tap');
  }

  keys(data: string): void {
    this.link.send({ type: 'keys', data });
  }

  live(): void {
    this.link.send({ type: 'scroll', lines: 0 });
  }

  scroll(lines: number): void {
    this.scrollLines += lines;
    if (this.scrollTimer) return;
    this.scrollTimer = setTimeout(() => {
      const total = this.scrollLines;
      this.scrollLines = 0;
      this.scrollTimer = null;
      if (total) this.link.send({ type: 'scroll', lines: total });
    }, SCROLL_EVERY_MS);
  }

  answer(reply: Reply): void {
    const { agent, approval } = this.store.get();
    if (agent === null || !approval || approval.answered) return;
    const { question } = approval;
    if (talkCapable(this.link.version)) this.link.send({ type: 'answerAsk', agent, ask: question.id, ...reply });
    else if (reply.option) this.link.send({ type: 'keys', data: reply.option });
    else return;
    this.answeredSig = question.id;
    this.settled(agent);
    this.store.patch({ approval: { question, answered: true } });
    if (this.answerTimer) clearTimeout(this.answerTimer);
    this.answerTimer = setTimeout(
      () => {
        this.answerTimer = null;
        const shown = this.store.get().approval;
        if (shown?.answered && shown.question.id === question.id) this.store.patch({ approval: null });
      },
      this.effects.reduced() ? 0 : ANSWER_MS,
    );
  }

  answerFrom(agent: AgentView, question: Question, option: { key: string; label: string }): void {
    if (this.link.store.get().phase !== 'live') {
      this.effects.toast("Can't reach the computer. Try again in a moment.", 'warn');
      return;
    }
    this.settled(agent.id);
    if (talkCapable(this.link.version)) {
      this.link.send({ type: 'answerAsk', agent: agent.id, ask: question.id, option: option.key });
      return;
    }
    this.screen.set(null);
    this.pending = { agent: agent.id, key: option.key, label: option.label, at: Date.now() };
    const size = this.wanted || QUIET_SIZE;
    this.link.send({ type: 'open', agent: agent.id, rows: size.rows, cols: size.cols });
  }

  private settled(id: number): void {
    const agent = this.findAgent(id);
    this.effects.buzz('done');
    const answered = new Map(this.store.get().answered);
    answered.set(id, (agent && agent.stateSince) || 0);
    this.store.patch({ answered });
    const known = this.unanswered.get(id);
    if (known) clearTimeout(known);
    this.unanswered.set(
      id,
      setTimeout(() => this.reopenQuestion(id), UNANSWERED_MS),
    );
  }

  private reopenQuestion(id: number): void {
    const timer = this.unanswered.get(id);
    if (timer) clearTimeout(timer);
    this.unanswered.delete(id);
    if (!this.store.get().answered.has(id)) return;
    const answered = new Map(this.store.get().answered);
    answered.delete(id);
    this.store.patch({ answered });
    this.answeredSig = '';
    this.approvalSig = '';
    this.peekKey = '';
    this.syncPeek();
    if (this.store.get().agent === id) this.askSoon();
  }

  submit(text: string): boolean {
    const task = text.trim();
    const agent = this.findAgent(this.store.get().agent);
    if (!agent) return false;
    if (task && holdsMessages(agent)) this.link.send({ type: 'enqueue', agent: agent.id, text: task });
    else if (task) this.link.send({ type: 'send', text });
    else this.link.send({ type: 'keys', data: ENTER });
    return true;
  }

  async submitWithFiles(text: string): Promise<boolean> {
    const files = await this.uploads.send();
    if (!files) return false;
    if (this.link.store.get().phase !== 'live') {
      this.effects.toast("Can't reach the computer. The files are ready, send again.", 'warn');
      return false;
    }
    const listed = files.map(file => `- ${file}`).join('\n');
    if (!this.submit(`${text.trim()}\n\n${ATTACHED_HEADING}\n${listed}`.trimStart())) return false;
    this.uploads.clear();
    return true;
  }

  begin(text: string): boolean {
    const start = this.starting(text.trim(), false);
    if (start) this.link.send(start);
    return Boolean(start);
  }

  async launch(text: string): Promise<boolean> {
    const start = this.starting(text.trim(), true);
    if (!start) return false;
    const attachments = await this.uploads.send();
    if (!attachments) return false;
    if (this.link.store.get().phase !== 'live') {
      this.effects.toast("Can't reach the computer. The files are ready, send again.", 'warn');
      return false;
    }
    this.link.send({ ...start, attachments });
    this.uploads.clear();
    return true;
  }

  private starting(task: string, attached: boolean): StartMsg | null {
    const who = this.currentWho();
    const ai = who !== FALLBACK_KIND;
    if (!task && ai && !attached) return null;
    const prefs = this.effects.prefs();
    const profile = ai ? this.currentProfile() : null;
    return {
      type: 'start',
      kind: who,
      session: this.currentSession(),
      cwd: this.currentWhere(),
      task,
      worktree: prefs.worktree && ai,
      bypass: prefs.bypass && ai,
      ...(profile ? { profile: profile.id } : {}),
    };
  }

  watchFolders(heard: (news: FolderNews) => void): () => void {
    this.folders = heard;
    return () => {
      if (this.folders === heard) this.folders = null;
    };
  }

  browse(path: string): void {
    this.folderSeq += 1;
    this.link.send({ type: 'folders', path, seq: this.folderSeq });
  }

  report(problem: string): void {
    this.effects.toast(problem, 'error');
  }

  makeFolder(parent: string, name: string): void {
    this.folderSeq += 1;
    this.link.send({ type: 'makeFolder', parent, name, seq: this.folderSeq });
  }

  search(root: string, query: string): void {
    this.folderSeq += 1;
    this.link.send({ type: 'folderSearch', root, query, seq: this.folderSeq });
  }

  private hear(message: BridgeMsg): void {
    switch (message.type) {
      case 'welcome':
        this.peekKey = '';
        this.dropEarlier();
        this.reopen();
        this.followChat();
        this.helpersKey = '';
        this.askHelpers();
        this.askSoon();
        this.askHelper();
        this.uploads.reset();
        this.octo.ask();
        break;
      case 'state':
        this.onOverview(message);
        break;
      case 'screen':
        this.applyScreen(message);
        break;
      case 'peek':
        this.onPeek(message.previews);
        break;
      case 'notice':
        this.effects.toast(message.text, message.tone);
        break;
      case 'folders':
      case 'folderSearch':
      case 'folderMade':
        if (this.folders && (!message.seq || message.seq === this.folderSeq)) this.folders(message);
        break;
      case 'diff':
        this.effects.diff(message);
        break;
      case 'chat':
        this.onChat(message);
        break;
      case 'chatBefore':
        this.onEarlier(message);
        break;
      case 'subagents':
        this.onHelpers(message);
        break;
      case 'subagentChat':
        this.onHelper(message);
        break;
      case 'ask':
        this.onAsk(message);
        break;
      case 'attached':
        this.uploads.hear(message);
        break;
      case 'orchestrator':
        this.octo.hearView(message);
        break;
      case 'orchestratorActivity':
        this.octo.hearActivity(message);
        break;
      case 'orchestratorInstructions':
        this.octo.hearInstructions(message);
        break;
      default:
        break;
    }
  }

  private startChat(agent: number): void {
    this.stopChat();
    this.chat.set({ agent, session: null, start: 0, next: 0, blocks: [], heard: false, earlier: false });
    this.followChat();
  }

  private dropEarlier(): void {
    const chat = this.chat.get();
    if (chat?.earlier) this.chat.set({ ...chat, earlier: false });
    const helper = this.helper.get();
    if (helper?.earlier) this.helper.set({ ...helper, earlier: false });
  }

  private followChat(): void {
    if (!this.chat.get() || !chatCapable(this.link.version)) return;
    this.askChat();
    if (!this.chatTimer) this.chatTimer = setInterval(() => this.askChat(), CHAT_EVERY_MS);
  }

  private stopChat(): void {
    if (this.chatTimer) clearInterval(this.chatTimer);
    this.chatTimer = null;
    this.chat.set(null);
  }

  private askChat(): void {
    const chat = this.chat.get();
    if (!chat || !chatCapable(this.link.version) || this.link.store.get().phase !== 'live') return;
    if (Date.now() - this.helpersAt >= HELPERS_EVERY_MS && this.helpers.get()?.list.some(helper => !helper.state || helper.state === 'working')) this.askHelpers();
    const agent = this.findAgent(chat.agent);
    if (chat.heard && agent && !alive(agent)) return;
    this.link.send({ type: 'chat', agent: chat.agent, session: chat.session, from: chat.next });
  }

  private onChat(message: ChatMsg): void {
    const chat = this.chat.get();
    if (!chat || chat.agent !== message.agent) return;
    const fresh = message.reset || message.session !== chat.session;
    if (!fresh && message.next === chat.next && chat.heard) return;
    const start = fresh || !chat.heard ? message.start || 0 : chat.start;
    this.chat.set({ agent: chat.agent, session: message.session, start, next: message.next, blocks: fold(fresh ? [] : chat.blocks, message.items, message.start === undefined), heard: true, earlier: fresh ? false : chat.earlier });
  }

  private onEarlier(message: ChatBeforeMsg): void {
    if (message.subagent) {
      const helper = this.helper.get();
      if (!helper || helper.agent !== message.agent || helper.helper !== message.subagent || helper.start !== message.before) return;
      this.helper.set({ ...helper, start: message.start, blocks: prepend(helper.blocks, message.items), earlier: false });
      return;
    }
    const chat = this.chat.get();
    if (!chat || chat.agent !== message.agent || chat.session !== message.session || chat.start !== message.before) return;
    this.chat.set({ ...chat, start: message.start, blocks: prepend(chat.blocks, message.items), earlier: false });
  }

  private askHelpers(): void {
    const helpers = this.helpers.get();
    if (!helpers || !talkCapable(this.link.version) || this.link.store.get().phase !== 'live') return;
    this.helpersAt = Date.now();
    this.link.send({ type: 'subagents', agent: helpers.agent });
  }

  private onHelpers(message: SubagentsMsg): void {
    const helpers = this.helpers.get();
    if (!helpers || helpers.agent !== message.agent) return;
    if (helpers.heard && JSON.stringify(helpers.list) === JSON.stringify(message.subagents)) return;
    this.helpers.set({ agent: message.agent, list: message.subagents, heard: true });
  }

  private askHelper(): void {
    const chat = this.helper.get();
    if (!chat || this.link.store.get().phase !== 'live') return;
    this.link.send({ type: 'subagentChat', agent: chat.agent, subagent: chat.helper, from: chat.next });
  }

  private onHelper(message: SubagentChatMsg): void {
    const chat = this.helper.get();
    if (!chat || chat.agent !== message.agent || chat.helper !== message.subagent) return;
    if (!message.reset && message.next === chat.next && chat.heard) return;
    const start = message.reset || !chat.heard ? message.start : chat.start;
    this.helper.set({ ...chat, start, next: message.next, steps: message.steps, blocks: fold(message.reset ? [] : chat.blocks, message.items, false), heard: true, earlier: message.reset ? false : chat.earlier });
  }

  private askSoon(): void {
    if (this.askTimer || !talkCapable(this.link.version)) return;
    const agent = this.findAgent(this.store.get().agent);
    if (!agent || !waiting(agent)) return;
    this.askTimer = setTimeout(() => {
      this.askTimer = null;
      const open = this.findAgent(this.store.get().agent);
      if (open && waiting(open)) this.link.send({ type: 'ask', agent: open.id });
    }, ASK_AFTER_MS);
  }

  private onAsk(message: AskMsg): void {
    const question = message.ask ? questionOf(message.ask) : null;
    this.keep(message.agent, question);
    if (message.agent !== this.store.get().agent) return;
    const agent = this.findAgent(message.agent);
    this.show(agent && waiting(agent) ? question : null, message.menu && !question);
  }

  private keep(agent: number, question: Question | null): void {
    const known = this.store.get().questions;
    if ((known.get(agent)?.id || null) === (question ? question.id : null)) return;
    const questions = new Map(known);
    if (question) questions.set(agent, question);
    else questions.delete(agent);
    this.store.patch({ questions });
  }

  private show(question: Question | null, menu: boolean): void {
    const state = this.store.get();
    if (state.menu !== menu) this.store.patch({ menu });
    if (!question || question.id === this.answeredSig) {
      if (state.approval && !state.approval.answered) this.store.patch({ approval: null });
      this.approvalSig = '';
      if (!question) this.answeredSig = '';
      return;
    }
    if (question.id === this.approvalSig) return;
    this.approvalSig = question.id;
    this.store.patch({ approval: { question, answered: false } });
  }

  private reopen(): void {
    const state = this.store.get();
    if (state.agent === null || !this.wanted) return;
    this.opened = true;
    this.link.send({ type: 'open', agent: state.agent, rows: this.wanted.rows, cols: this.wanted.cols });
  }

  private onOverview(overview: Overview): void {
    const state = this.store.get();
    if (state.filter !== null && !overview.sessions.some(session => session.name === state.filter)) this.store.patch({ filter: null });
    this.forget(overview);
    const chosen = this.store.get().savedView;
    if (chosen !== null && !(overview.views || []).some(view => view.id === chosen)) this.store.patch({ savedView: null });
    this.syncPeek();
    this.judge();
    const agent = this.findAgent(this.store.get().agent);
    if (agent && !talkCapable(this.link.version)) this.helpers.set({ agent: agent.id, list: agent.subagents || [], heard: true });
    const key = agent ? `${agent.state}:${agent.stateSince}:${(agent.subagents || []).map(helper => helper.startedAt).join(',')}` : '';
    if (key === this.helpersKey) return;
    this.helpersKey = key;
    this.askHelpers();
    if (agent && !waiting(agent)) this.show(null, false);
    this.askSoon();
  }

  private forget(overview: Overview): void {
    const { answered } = this.store.get();
    if (!answered.size) return;
    const kept = new Map([...answered].filter(([id, since]) => overview.agents.some(agent => agent.id === id && waiting(agent) && (agent.stateSince || 0) === since)));
    if (kept.size === answered.size) return;
    for (const id of answered.keys()) {
      const timer = kept.has(id) ? undefined : this.unanswered.get(id);
      if (!timer) continue;
      clearTimeout(timer);
      this.unanswered.delete(id);
    }
    this.store.patch({ answered: kept });
  }

  private onPeek(previews: { agent: number; lines: Run[][] }[]): void {
    for (const preview of previews) {
      const asked = model.choices(preview.lines.map(model.runsText));
      this.keep(preview.agent, asked ? questionFrom(asked) : null);
    }
  }

  private syncPeek(): void {
    if (!this.overview()) return;
    const asking = this.agents().filter(waiting);
    const key = asking.map(agent => `${agent.id}:${agent.stateSince}`).join(',');
    if (key === this.peekKey) return;
    this.peekKey = key;
    const { questions } = this.store.get();
    const kept = new Map([...questions].filter(([id]) => asking.some(agent => agent.id === id)));
    if (kept.size !== questions.size) this.store.patch({ questions: kept });
    if (!asking.length) return;
    if (talkCapable(this.link.version)) asking.forEach(agent => this.link.send({ type: 'ask', agent: agent.id }));
    else this.link.send({ type: 'peek', agents: asking.map(agent => agent.id), rows: PEEK_ROWS });
  }

  private applyScreen(message: ScreenMsg): void {
    if (message.agent !== this.store.get().agent && message.agent !== this.pending?.agent) return;
    const current = this.screen.get();
    const fresh = message.full || !current || current.rows.length !== message.rows;
    const rows = fresh ? Array.from({ length: message.rows }, () => NO_RUNS) : current.rows.slice();
    for (const [index, runs] of message.lines) {
      if (index < rows.length) rows[index] = runs;
    }
    this.screen.set({ rows, cols: message.cols, cursor: message.cursor, scroll: message.scroll });
    this.settlePending(message.agent);
    this.judge();
    this.askSoon();
  }

  private lines(): string[] {
    const screen = this.screen.get();
    return screen ? screen.rows.map(model.runsText) : [];
  }

  private judge(): void {
    if (talkCapable(this.link.version)) return;
    const agent = this.findAgent(this.store.get().agent);
    if (!agent) return;
    const screen = this.screen.get();
    const asked = waiting(agent) && screen && !screen.scroll ? model.choices(this.lines()) : null;
    this.show(asked ? questionFrom(asked) : null, false);
  }

  private settlePending(id: number): void {
    const pending = this.pending;
    if (!pending || pending.agent !== id) return;
    this.pending = null;
    if (Date.now() - pending.at > PENDING_MS) {
      this.reopenQuestion(id);
      return;
    }
    const asked = model.choices(this.lines());
    const same = asked && asked.options.some(choice => choice.key === pending.key && choice.label === pending.label);
    if (same) this.link.send({ type: 'keys', data: pending.key });
    else {
      this.effects.toast('The question changed. Read it again before you answer.', 'warn');
      this.reopenQuestion(id);
    }
    if (this.store.get().agent !== null) return;
    this.screen.set(null);
    this.link.send({ type: 'close' });
  }
}
