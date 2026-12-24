import { baseName, filesRead } from './chat.js';
import { h, place, svg } from './dom.js';
import { duration, plural } from './format.js';
import { t } from './i18n.js';

const WIDTH = 380;
const CENTER = WIDTH / 2;
const SIDE = 184;
const MIDDLE = 240;
const HEIGHT = 56;
const FAN = 18;
const LINE_GAP = 34;
const RADIUS = 8;
const MAX_SUBAGENTS = 8;
const MAX_LISTED = 12;
export const ROOT = 'agent';

const TEST_TONES = { passed: 'done', failed: 'lost', running: 'accent', untrusted: 'waiting' };

function rootNode(agent, at) {
  const since = agent.stateSince ? duration(at - agent.stateSince) : '';
  const lines = {
    working: { tone: 'accent', text: t('Working · {time}', { time: duration(at - (agent.turnStarted || agent.stateSince || at)) }) },
    paused: { tone: 'waiting', text: t('Waiting for you · {time}', { time: since }) },
    done: { tone: 'done', text: t('Done') },
    lost: { tone: 'lost', text: t('Interrupted') },
    exited: { tone: 'muted', text: t('Ended') },
  };
  return { id: ROOT, title: agent.name, ...(lines[agent.state] || { tone: 'muted', text: t('Idle') }), active: agent.state === 'working', about: agent.task || '' };
}

function subagentNode(sub, at) {
  const time = duration(Math.max(0, (sub.endedAt || at) - sub.startedAt));
  const working = sub.state === 'working';
  const text = working ? `${sub.activity || t('Working')} · ${time}` : sub.state === 'done' ? t('Done · {time}', { time }) : t('Stopped · {time}', { time });
  return { id: `subagent-${sub.id}`, subagent: sub.id, title: sub.role, text, tone: working ? 'accent' : sub.state === 'done' ? 'done' : 'muted', active: working, about: sub.description, aside: [sub.activity, time].filter(Boolean).join(' · ') };
}

function testText(test, at) {
  const ago = test.finishedAt ? duration(at - test.finishedAt) : null;
  if (test.state === 'running') return t('Running…');
  if (test.state === 'passed') return ago ? t('Passed {time} ago', { time: ago }) : t('Passed');
  if (test.state === 'failed') return ago ? t('Failed {time} ago', { time: ago }) : t('Failed');
  return t('Not trusted yet');
}

export function mapLevels({ agent, info, subagents, log, at }) {
  const started = agent.turnStarted || agent.startedAt || 0;
  const recent = subagents.filter((sub) => sub.state === 'working' || (sub.endedAt || 0) >= started);
  const shown = recent.slice(-MAX_SUBAGENTS);
  const helpers = shown.map((sub) => subagentNode(sub, at));
  if (recent.length > shown.length) helpers.push({ id: 'more', title: t('{count} more', { count: recent.length - shown.length }), text: t('Subagents that already ended'), tone: 'muted', about: '' });
  const files = filesRead(log);
  if (files.length) {
    const names = files.map(baseName);
    helpers.push({ id: 'read', title: plural(files.length, t('file read'), t('files read')), text: names.join(', '), tone: 'muted', about: '', list: files });
  }
  const levels = [[rootNode(agent, at)]];
  if (helpers.length) levels.push(helpers);
  const changes = info?.changes || [];
  if (changes.length) {
    const plus = changes.reduce((sum, file) => sum + file.insertions, 0);
    const minus = changes.reduce((sum, file) => sum + file.deletions, 0);
    levels.push([{ id: 'changes', title: plural(changes.length, t('file changed'), t('files changed')), text: `+${plus} −${minus}`, tone: 'done', about: '', list: changes.map((file) => file.path) }]);
  }
  const results = [];
  if (info?.test) results.push({ id: 'test', title: info.test.command, text: testText(info.test, at), tone: TEST_TONES[info.test.state] || 'muted', about: '' });
  const commits = (info?.commits || []).filter((commit) => commit.onBranch);
  if (commits.length) results.push({ id: 'commits', title: plural(commits.length, t('commit'), t('commits')), text: t('Last one {time} ago', { time: duration(at - commits[0].at) }), tone: 'muted', about: '', list: commits.map((commit) => `${commit.hash} ${commit.subject}`) });
  if (results.length) levels.push(results);
  if (agent.branch) {
    const busy = agent.state === 'working' || agent.state === 'paused';
    levels.push([{ id: 'merge', title: t('Merge'), text: busy ? t('When the agent finishes') : t('Ready when you are'), tone: 'muted', about: t('Joins {branch} into the current branch of the repository.', { branch: agent.branch }), pending: true, ready: !busy }]);
  }
  return levels;
}

export function layout(levels) {
  const rows = levels.flatMap((nodes) => {
    const lines = [];
    for (let at = 0; at < nodes.length; at += 2) lines.push(nodes.slice(at, at + 2));
    return lines;
  });
  const placed = [];
  const edges = [];
  let y = 0;
  rows.forEach((row, index) => {
    if (index) y += LINE_GAP;
    const pair = row.length === 2;
    row.forEach((node, column) => {
      const width = pair ? SIDE : MIDDLE;
      const x = pair ? column * (WIDTH - SIDE) : (WIDTH - MIDDLE) / 2;
      placed.push({ node, x, y, width, height: HEIGHT });
      const middle = x + width / 2;
      const last = index === rows.length - 1;
      if (index) edges.push({ path: pair ? fanOut(middle, y) : `M${CENTER} ${y - LINE_GAP / 2}V${y}`, pending: Boolean(node.pending), active: Boolean(node.active) });
      if (!last) edges.push({ path: pair ? fanIn(middle, y + HEIGHT) : `M${CENTER} ${y + HEIGHT}V${y + HEIGHT + LINE_GAP / 2}`, pending: Boolean(rows[index + 1][0].pending), active: false });
    });
    y += HEIGHT;
  });
  return { width: WIDTH, height: y, placed, edges };
}

function fanOut(x, y) {
  const bus = y - LINE_GAP / 2;
  const side = x < CENTER ? -1 : 1;
  return `M${CENTER} ${bus}H${x - side * RADIUS}Q${x} ${bus} ${x} ${bus + RADIUS}V${y}`;
}

function fanIn(x, y) {
  const bus = y + LINE_GAP / 2;
  const side = x < CENTER ? -1 : 1;
  return `M${x} ${y}V${bus - RADIUS}Q${x} ${bus} ${x - side * RADIUS} ${bus}H${CENTER}`;
}

export class AgentMap {
  constructor(handlers) {
    this.handlers = handlers;
    this.selected = null;
    this.node = h('div', { class: 'agent-map' });
    this.signature = null;
  }

  reset() {
    this.selected = null;
    this.signature = null;
    this.node.replaceChildren();
  }

  render(facts) {
    const levels = mapLevels(facts);
    const nodes = levels.flat();
    if (!nodes.some((node) => node.id === this.selected)) this.selected = (nodes.find((node) => node.active && node.id !== ROOT) || nodes[1] || nodes[0]).id;
    const signature = JSON.stringify([this.selected, levels]);
    if (signature === this.signature) return;
    this.signature = signature;
    const { width, height, placed, edges } = layout(levels);
    const lines = edges.map((edge) => `<path class="${edge.pending ? 'pending' : edge.active ? 'active' : ''}" d="${edge.path}" fill="none"/>`).join('');
    const canvas = h('div', { class: 'map-canvas', style: `width:${width}px;height:${height}px` }, svg(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${lines}</svg>`));
    for (const { node, x, y, width: wide } of placed) {
      canvas.append(
        h(
          'button',
          {
            class: `map-node tone-${node.tone}${node.active ? ' active' : ''}${node.pending ? ' pending' : ''}`,
            type: 'button',
            style: `left:${x}px;top:${y}px;width:${wide}px`,
            'aria-pressed': String(node.id === this.selected),
            title: node.title,
            onclick: () => {
              this.selected = node.id;
              this.render(facts);
            },
          },
          h('span', { class: 'map-title' }, node.title),
          h('span', { class: 'map-text' }, node.text),
        ),
      );
    }
    place(this.node, [canvas, this.card(nodes.find((node) => node.id === this.selected), facts)]);
  }

  card(node, facts) {
    const list = node.list || [];
    const action = this.action(node, facts);
    return h(
      'div',
      { class: 'map-card' },
      h('div', { class: 'map-card-head' }, h('span', { class: 'map-card-title' }, node.title), h('span', { class: 'map-card-aside' }, node.aside || (list.length ? '' : node.text))),
      node.about ? h('span', { class: 'map-card-text' }, node.about) : null,
      list.length ? h('div', { class: 'map-card-list' }, ...list.slice(0, MAX_LISTED).map((line) => h('span', { title: line }, line)), list.length > MAX_LISTED ? h('span', null, t('and {count} more', { count: list.length - MAX_LISTED })) : null) : null,
      action ? h('button', { class: 'link-button', type: 'button', disabled: node.id === 'merge' && !node.ready, onclick: action.run }, action.text) : null,
    );
  }

  action(node, { agent }) {
    const { conversation, capable, diff, tests, merge } = this.handlers;
    if (node.subagent) return { text: t('See in the conversation'), run: () => conversation(node.subagent) };
    if (node.id === 'changes') return { text: t('Open diff'), run: () => diff(agent) };
    if (node.id === 'test') return { text: t('Output'), run: () => tests(agent) };
    if (node.id === 'merge') return { text: t('Merge'), run: () => merge(agent) };
    if (node.id === 'commits' || node.id === 'more' || !capable(agent)) return null;
    return { text: t('See in the conversation'), run: () => conversation(null) };
  }
}
