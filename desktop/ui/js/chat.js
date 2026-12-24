import { t } from './i18n.js';

export const UI_KINDS = ['claude', 'codex'];
export const SUBAGENT_TOOLS = ['Agent', 'Task'];
export const MAX_PAGES = 24;
const PAGE_ITEMS = 120;
const FILE_TOOLS = ['Read', 'Edit', 'MultiEdit', 'NotebookEdit', 'Write', 'Delete'];
const CHANGE_TOOLS = ['Edit', 'MultiEdit', 'NotebookEdit', 'Write', 'Delete'];
const PATH_SEPARATOR = /[\\/]/;
const FOUND = /^Found \d+/;
const MIN_STEP_MS = 1000;
const TITLES = {
  Read: t('Read'),
  Edit: t('Edited'),
  MultiEdit: t('Edited'),
  NotebookEdit: t('Edited'),
  Write: t('Wrote'),
  Delete: t('Deleted'),
  Bash: t('Ran'),
  Grep: t('Searched'),
  Glob: t('Searched'),
  TodoWrite: t('Updated the plan'),
  WebFetch: t('Fetched'),
  WebSearch: t('Searched the web'),
  Skill: t('Used a skill'),
  ImageGen: t('Drew an image'),
};

const INTERRUPTED = /^\[Request interrupted by user[^\]]*\]$/;

export const emptyLog = () => ({ session: null, start: 0, next: 0, pages: [] });

export function addPage(log, page) {
  const session = page.session ?? log.session;
  if (page.reset || session !== log.session) {
    return { session, start: page.start ?? 0, next: page.next, pages: page.items.length ? [{ start: page.start ?? 0, items: page.items }] : [] };
  }
  if (!page.items.length) return page.next === log.next ? log : { ...log, next: page.next };
  const last = log.pages.at(-1);
  if (last && last.items.length + page.items.length <= PAGE_ITEMS) {
    const joined = { start: last.start, items: [...last.items, ...page.items] };
    return { ...log, next: page.next, pages: [...log.pages.slice(0, -1), joined] };
  }
  const at = page.start ?? log.next;
  return { ...log, next: page.next, pages: [...log.pages, { start: at, items: page.items }] };
}

export function addEarlier(log, page) {
  if (page.before !== log.start || page.start >= log.start) return log;
  const pages = page.items.length ? [{ start: page.start, items: page.items }, ...log.pages] : log.pages;
  return { ...log, start: page.start, pages };
}

export function dropOldest(log) {
  if (log.pages.length <= MAX_PAGES) return log;
  const pages = log.pages.slice(-MAX_PAGES);
  return { ...log, start: pages[0].start, pages };
}

export function blocksOf(log) {
  const blocks = [];
  const steps = new Map();
  for (const page of log.pages) {
    page.items.forEach((item, index) => {
      const key = `${page.start}-${index}`;
      if (item.kind === 'result') {
        const step = steps.get(item.id);
        if (step) step.outcome = item;
        return;
      }
      if (item.kind !== 'step') {
        const type = item.kind === 'user' && INTERRUPTED.test(item.text) ? 'interrupted' : item.kind;
        blocks.push({ type, key, text: item.text, at: item.at ?? null });
        return;
      }
      const step = { ...item, outcome: null };
      const type = SUBAGENT_TOOLS.includes(item.tool) ? 'agents' : 'steps';
      const last = blocks.at(-1);
      if (last && last.type === type) last.steps.push(step);
      else blocks.push({ type, key, steps: [step] });
      steps.set(item.id, step);
    });
  }
  return blocks;
}

export const baseName = (path) => path.split(PATH_SEPARATOR).filter(Boolean).pop() || path;

function stepTime(step) {
  if (!step.outcome || !step.at || !step.outcome.at) return null;
  const took = step.outcome.at - step.at;
  return took >= MIN_STEP_MS ? took : null;
}

function patchOf(step) {
  const patch = step.outcome?.patch;
  if (Array.isArray(patch) && patch.length) return patch.map(({ at, text }) => ({ at, kind: lineKind(text), text: text.slice(1) }));
  return step.body.map((text) => ({ at: null, kind: lineKind(text), text: text.replace(/^[+-] /, '') }));
}

export function lineKind(text) {
  if (text.startsWith('+')) return 'add';
  return text.startsWith('-') ? 'del' : 'same';
}

function rowOf(step) {
  const changes = CHANGE_TOOLS.includes(step.tool);
  const lines = changes ? patchOf(step) : null;
  const failed = Boolean(step.outcome?.failed);
  const output = step.outcome ? step.outcome.body : [];
  return {
    key: step.id,
    state: step.outcome ? (failed ? 'failed' : 'done') : 'running',
    title: TITLES[step.tool] || toolName(step.tool),
    note: step.detail,
    at: step.at ?? null,
    took: stepTime(step),
    aside: step.tool === 'Grep' && step.outcome && FOUND.test(step.outcome.summary) ? step.outcome.summary : null,
    plus: changes ? lines.filter((line) => line.kind === 'add').length : 0,
    minus: changes ? lines.filter((line) => line.kind === 'del').length : 0,
    lines,
    output: changes && !failed ? [] : [...(step.tool === 'Bash' && step.body.length > 1 ? step.body.map((line) => `$ ${line}`) : []), ...output],
    plan: step.tool === 'TodoWrite' ? step.body : null,
  };
}

export function toolName(tool) {
  const [prefix, server, ...name] = tool.split('__');
  return prefix === 'mcp' && name.length ? `${server} · ${name.join('__')}` : tool;
}

export function stepRows(steps) {
  const rows = [];
  let reads = [];
  const flush = () => {
    if (reads.length === 1) rows.push(rowOf(reads[0]));
    else if (reads.length) {
      const failed = reads.some((step) => step.outcome?.failed);
      rows.push({
        ...rowOf(reads[0]),
        state: reads.some((step) => !step.outcome) ? 'running' : failed ? 'failed' : 'done',
        title: t('Read {count} files', { count: new Set(reads.map((step) => step.detail)).size }),
        note: [...new Set(reads.map((step) => baseName(step.detail)))].join(', '),
        took: null,
        output: [...new Set(reads.map((step) => step.detail))],
      });
    }
    reads = [];
  };
  for (const step of steps) {
    if (step.tool === 'Read') {
      reads.push(step);
      continue;
    }
    flush();
    rows.push(rowOf(step));
  }
  flush();
  return rows;
}

export function agentRows(steps, subagents) {
  const byCall = new Map(subagents.filter((sub) => sub.call).map((sub) => [sub.call, sub]));
  return steps.map((step) => {
    const sub = byCall.get(step.id) || null;
    const finished = step.outcome ? (step.outcome.failed ? 'stopped' : 'done') : 'working';
    return {
      key: step.id,
      id: sub ? sub.id : null,
      state: sub ? sub.state : finished,
      role: sub ? sub.role : t('Subagent'),
      description: (sub && sub.description) || step.detail,
      activity: sub ? (sub.state === 'done' ? sub.result || sub.activity : sub.activity) : step.outcome?.summary || '',
      startedAt: sub ? sub.startedAt : step.at ?? null,
      endedAt: sub ? sub.endedAt ?? null : step.outcome?.at ?? null,
    };
  });
}

function askedAt(log, before = Infinity) {
  for (const page of log.pages.toReversed()) {
    const said = page.items.findLast((item) => item.kind === 'user' && !INTERRUPTED.test(item.text) && (item.at ?? 0) <= before);
    if (said) return said.at ?? 0;
  }
  return Infinity;
}

export function recentSubagents(subagents, agent, log) {
  const since = (started) => subagents.filter((sub) => sub.state === 'working' || (sub.endedAt || 0) >= started);
  const started = Math.min(agent?.turnStarted || Infinity, askedAt(log));
  if (started === Infinity) return subagents;
  const recent = since(started);
  if (recent.length || !subagents.length) return recent;
  return since(askedAt(log, Math.max(...subagents.map((sub) => sub.startedAt || 0))));
}

export function filesRead(log) {
  const files = new Set();
  for (const page of log.pages) for (const item of page.items) if (item.kind === 'step' && item.tool === 'Read' && item.detail) files.add(item.detail);
  return [...files];
}

export const isFileTool = (tool) => FILE_TOOLS.includes(tool);

const FENCE = /^\s*(```+|~~~+)/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()`]+[^\s<>()`.,;:!?'"])/;
const LINK = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/;
const MAX_TABLE_ROWS = 200;

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));

export function inline(text) {
  return text
    .split(INLINE)
    .filter(Boolean)
    .map((part) => {
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { kind: 'code', text: part.slice(1, -1) };
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { kind: 'bold', text: part.slice(2, -2) };
      const link = part.match(LINK);
      if (link) return { kind: 'link', text: link[1], url: link[2] };
      if (/^https?:\/\//.test(part)) return { kind: 'link', text: part, url: part };
      return { kind: 'text', text: part };
    });
}

export function prose(text) {
  const lines = text.split('\n');
  const parts = [];
  let said = [];
  const flush = () => {
    if (said.length) parts.push({ kind: 'text', lines: said });
    said = [];
  };
  const listed = (item) => {
    flush();
    const last = parts.at(-1);
    if (last && last.kind === 'list') last.items.push(item);
    else parts.push({ kind: 'list', items: [item] });
  };
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    const fence = line.match(FENCE);
    if (fence) {
      flush();
      const code = [];
      at += 1;
      while (at < lines.length && !lines[at].trim().startsWith(fence[1])) {
        code.push(lines[at]);
        at += 1;
      }
      parts.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    if (line.includes('|') && at + 1 < lines.length && lines[at + 1].includes('-') && TABLE_RULE.test(lines[at + 1]) && cells(lines[at + 1]).length === cells(line).length) {
      flush();
      const head = cells(line);
      const rows = [];
      at += 2;
      while (at < lines.length && lines[at].trim() && lines[at].includes('|')) {
        const row = cells(lines[at]);
        if (rows.length < MAX_TABLE_ROWS) rows.push(head.map((_, column) => row[column] ?? ''));
        at += 1;
      }
      at -= 1;
      parts.push({ kind: 'table', head, rows });
      continue;
    }
    const heading = line.match(HEADING);
    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    const quote = line.match(QUOTE);
    if (heading) {
      flush();
      parts.push({ kind: 'heading', text: heading[2] });
    } else if (RULE.test(line)) {
      flush();
      parts.push({ kind: 'rule' });
    } else if (bullet) listed({ mark: '•', depth: Math.floor(bullet[1].length / 2), text: bullet[2] });
    else if (numbered) listed({ mark: `${numbered[2]}.`, depth: Math.floor(numbered[1].length / 2), text: numbered[3] });
    else if (quote) {
      flush();
      parts.push({ kind: 'quote', text: quote[1] });
    } else if (!line.trim()) flush();
    else if (/^\s{2,}/.test(line) && !said.length && parts.at(-1)?.kind === 'list') {
      const items = parts.at(-1).items;
      items[items.length - 1] = { ...items.at(-1), text: `${items.at(-1).text} ${line.trim()}` };
    } else said.push(line);
  }
  flush();
  return parts;
}

export function askTitle(ask) {
  if (ask.tool === 'Bash') return t('Can I run this command?');
  if (['Edit', 'MultiEdit', 'NotebookEdit'].includes(ask.tool)) return t('Can I edit {file}?', { file: baseName(ask.detail) });
  if (ask.tool === 'Write') return t('Can I write {file}?', { file: baseName(ask.detail) });
  return ask.question || t('It is asking you something');
}

export function askLabel(option, ask) {
  const known = ask.tool && ask.tool !== 'AskUserQuestion' && ask.options.length <= 3;
  if (!known) return option.label;
  const once = ask.options.filter((other) => other.role === option.role).length === 1;
  if (!once) return option.label;
  return { allow: t('Allow'), always: t('Always allow here'), deny: t('Deny') }[option.role] || option.label;
}
