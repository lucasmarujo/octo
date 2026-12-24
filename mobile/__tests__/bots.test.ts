import { AppState } from 'react-native';

import type { Heard } from '../src/core/link';
import type { BotDraftBody, BotMessage, BotRun, BotView, BridgeMsg, PhoneMsg, Template } from '../src/core/protocol';
import {
  BOTS_POLL_MS,
  BOTS_REFRESH_MS,
  BOTS_WAIT_MS,
  afterSaveMessages,
  ALL_TEMPLATES,
  botAction,
  botLine,
  botMood,
  BotsFeed,
  botsCapable,
  canDescribe,
  canSay,
  capLine,
  checkLine,
  costText,
  draftFromSentenceMessage,
  draftFromTemplateMessage,
  DRAFT_WAIT_MS,
  durationText,
  filterTemplates,
  MAX_SAY_CHARS,
  nameColor,
  needsApproval,
  readBot,
  readBots,
  readDraft,
  readTemplates,
  recentFolders,
  templateLine,
  isDraftProblem,
  readChat,
  readTelegram,
  runLine,
  SAY_WAIT_MS,
  sayMessage,
  startedBy,
  telegramChange,
  telegramLine,
  thinkingIn,
  triggerText,
  webhookOffMessage,
  whenText,
  autonomyText,
  draftOf,
  editable,
  nextText,
  readClock,
  restsText,
  spentLine,
  timingOf,
  triggersFor,
} from '../src/core/bots';
import { colorOf } from '../src/core/mascot';

declare const __dirname: string;

const MIN = 60_000;
const NOW = new Date(2026, 11, 9, 12, 0).getTime();

function run(extra: Partial<BotRun> = {}): BotRun {
  return { at: NOW - 30 * MIN, result: 'done', note: '', summary: '', unpriced: false, ...extra };
}

function bot(extra: Partial<BotView> = {}): BotView {
  return {
    id: 2,
    name: 'Nightly',
    instructions: 'update deps',
    agent: 'claude',
    folder: '/w',
    autonomy: 'askBefore',
    effectiveAutonomy: 'askBefore',
    triggers: { manual: true, schedules: [] },
    spentToday: 0,
    enabled: true,
    running: false,
    history: [],
    ...extra,
  };
}

function message(extra: Partial<BotMessage> = {}): BotMessage {
  return { id: 1, at: NOW, author: 'bot', text: 'hi', status: 'done', ...extra };
}

function fake(version: string | null) {
  const sent: PhoneMsg[] = [];
  let heard: Heard | null = null;
  const source = {
    version,
    send: (item: PhoneMsg) => {
      sent.push(item);
    },
    listen: (listener: Heard) => {
      heard = listener;
      return () => {
        heard = null;
      };
    },
  };
  return { sent, source, hear: (item: BridgeMsg) => heard && heard(item, null), listening: () => heard !== null };
}

function viewOf(view: BotView): BridgeMsg {
  return { type: 'bot', ...view };
}

describe('the version gate of the bots', () => {
  it('opens from 0.2.63 and hides the entry for an older or unknown desktop', () => {
    expect(botsCapable('0.2.63')).toBe(true);
    expect(botsCapable('0.3.0')).toBe(true);
    expect(botsCapable('0.2.62')).toBe(false);
    expect(botsCapable(null)).toBe(false);
  });
});

describe('the messages and replies of the bots', () => {
  it('builds the actions and the chat message the desktop reads', () => {
    expect(botAction('approveBot', 2)).toEqual({ type: 'approveBot', id: 2 });
    expect(botAction('denyBot', 2)).toEqual({ type: 'denyBot', id: 2 });
    expect(botAction('runBot', 2)).toEqual({ type: 'runBot', id: 2 });
    expect(botAction('pauseBot', 2)).toEqual({ type: 'pauseBot', id: 2 });
    expect(botAction('resumeBot', 2)).toEqual({ type: 'resumeBot', id: 2 });
    expect(sayMessage(2, '  hello  ')).toEqual({ type: 'botSay', id: 2, text: 'hello' });
  });

  it('reads only well formed replies', () => {
    expect(readBots({ type: 'bots', bots: [bot()] })).toHaveLength(1);
    expect(readBots({ type: 'bots' } as unknown as BridgeMsg)).toBeNull();
    expect(readBot(viewOf(bot()))).toEqual(bot());
    expect(readBot({ type: 'bot', id: 2 } as unknown as BridgeMsg)).toBeNull();
    expect(readChat({ type: 'botChat', id: 2, messages: [message()] })).toEqual({ id: 2, messages: [message()] });
    expect(readChat({ type: 'botChat', id: 2 } as unknown as BridgeMsg)).toBeNull();
    expect(readBots({ type: 'notice', text: 'x', tone: 'info' })).toBeNull();
  });
});

describe('the mood of a bot', () => {
  it('follows running, waiting, failed, paused, responded and idle in that order', () => {
    expect(botMood(bot({ running: true, waiting: 5, last: run({ result: 'failed' }) }), NOW)).toBe('working');
    expect(botMood(bot({ waiting: 5, last: run({ result: 'failed' }) }), NOW)).toBe('waiting');
    expect(botMood(bot({ last: run({ result: 'testsFailed' }), enabled: false }), NOW)).toBe('failed');
    expect(botMood(bot({ enabled: false, last: run() }), NOW)).toBe('asleep');
    expect(botMood(bot({ pausedUntil: NOW + MIN, last: run() }), NOW)).toBe('asleep');
    expect(botMood(bot({ pausedUntil: NOW - MIN, last: run({ at: NOW - 3 * 60 * MIN }) }), NOW)).toBe('idle');
    expect(botMood(bot({ last: run({ at: NOW - 5 * MIN }) }), NOW)).toBe('responded');
    expect(botMood(bot({ last: run() }), NOW)).toBe('idle');
    expect(botMood(bot({ last: run({ result: 'passed', ended: NOW - MIN }) }), NOW)).toBe('responded');
    expect(botMood(bot({ last: run({ at: NOW - 3 * 60 * MIN }) }), NOW)).toBe('idle');
    expect(botMood(bot(), NOW)).toBe('idle');
  });

  it('colors the name like the mascot', () => {
    expect(nameColor(bot({ avatarColor: '#123abc' }))).toBe('#123abc');
    expect(nameColor(bot({ avatarSeed: 'abc123' }))).toBe(colorOf('abc123'));
    expect(nameColor(bot())).toBe(colorOf('bot-2'));
  });
});

describe('the words of the bots', () => {
  it('formats durations and costs', () => {
    expect(durationText(14_000)).toBe('14s');
    expect(durationText(134_000)).toBe('2m 14s');
    expect(durationText(1_200_000)).toBe('20m 00s');
    expect(durationText(3_900_000)).toBe('1h 05m');
    expect(durationText(null)).toBe('0s');
    expect(costText({ cost: 140_000, unpriced: false })).toBe('$0.14');
    expect(costText({ cost: null, unpriced: false })).toBe('$0.00');
    expect(costText({ cost: null, unpriced: true })).toBe('no price');
    expect(capLine(bot({ spentToday: 140_000, dailyCap: 5_000_000 }))).toBe('$0.14 of $5.00 used today');
    expect(capLine(bot())).toBe('No limit');
    expect(spentLine(bot({ spentToday: 140_000 }))).toBe('$0.14 today');
    expect(spentLine(bot({ spentToday: 140_000, spentMonth: 420_000 }))).toBe('$0.42 this month');
  });

  it('says when a run happened', () => {
    expect(whenText(new Date(2026, 11, 9, 9, 5).getTime(), NOW)).toBe('Today, 9:05');
    expect(whenText(new Date(2026, 11, 8, 18, 30).getTime(), NOW)).toBe('Yesterday, 18:30');
    expect(whenText(new Date(2026, 11, 5, 9, 0).getTime(), NOW)).toBe('Saturday, 9:00');
    expect(whenText(new Date(2026, 10, 20, 9, 0).getTime(), NOW)).toBe('Nov 20, 9:00');
  });

  it('describes the schedules and the next run', () => {
    const weekdays = { manual: true, schedules: [{ kind: 'weekdays' as const, days: [1, 2, 3, 4, 5], at: 540 }] };
    expect(triggerText(bot({ triggers: weekdays }))).toBe('Weekdays, 9:00');
    expect(triggerText(bot({ triggers: { manual: true, schedules: [{ kind: 'weekdays', days: [4, 1], at: 450 }] } }))).toBe('Mon, Thu, 7:30');
    expect(triggerText(bot({ triggers: { manual: true, schedules: [{ kind: 'weekdays', days: [5], at: 450 }] } }))).toBe('Friday, 7:30');
    expect(triggerText(bot({ triggers: { manual: true, schedules: [{ kind: 'daily', at: 120 }, { kind: 'every', hours: 4 }] } }))).toBe('Every day, 2:00 and 1 more');
    expect(triggerText(bot({ triggers: { manual: true, schedules: [{ kind: 'every', hours: 4 }] } }))).toBe('Every 4 hours');
    expect(triggerText(bot())).toBe('Only when you ask');
    const tomorrow = bot({ triggers: weekdays, nextDue: new Date(2026, 11, 10, 9, 0).getTime() });
    expect(nextText(tomorrow, NOW)).toBe('Next: tomorrow, 9:00');
    expect(restsText(tomorrow, NOW)).toBe('Rests until tomorrow');
    expect(restsText(bot({ triggers: weekdays, nextDue: new Date(2026, 11, 9, 15, 0).getTime() }), NOW)).toBe('Rests until 15:00');
    expect(nextText({ ...tomorrow, enabled: false }, NOW)).toBeNull();
    expect(nextText(bot({ nextDue: NOW + MIN }), NOW)).toBeNull();
    expect(restsText(bot(), NOW)).toBe('Works when you ask');
  });

  it('writes the line of a run and of a bot', () => {
    expect(runLine(run({ summary: 'Triaged 14 issues\nmore' }))).toEqual({ text: 'Triaged 14 issues', tone: 'done' });
    expect(runLine(run({ result: 'failed', note: 'timed out' }))).toEqual({ text: 'timed out', tone: 'lost' });
    expect(runLine(run({ result: 'skippedCap' }))).toEqual({ text: 'Did not run, over the limit of the day', tone: 'waiting' });
    expect(runLine(run({ result: 'skippedRunning' })).text).toBe('Did not run, still busy');
    expect(runLine(run({ result: 'skippedCheck' })).text).toBe('Did not run, nothing new');
    expect(botLine(bot({ waiting: 4, running: true }), NOW).text).toBe('Needs your OK');
    expect(botLine(bot({ running: true }), NOW).text).toBe('Working now');
    expect(botLine(bot({ pausedUntil: NOW + MIN, dailyCap: 1_000_000 }), NOW).text).toBe('Rests, over $1.00 today');
    expect(botLine(bot({ enabled: false }), NOW)).toEqual({ text: 'Off', tone: 'muted' });
    expect(botLine(bot({ last: run({ result: 'failed' }) }), NOW)).toEqual({ text: 'Could not finish last time', tone: 'lost' });
    expect(botLine(bot(), NOW).text).toBe('Only when you ask');
  });

  it('finds the bots that need the user', () => {
    expect(needsApproval([bot({ id: 1, waiting: 9 }), bot({ id: 2 })]).map(item => item.id)).toEqual([1]);
    expect(needsApproval(null)).toEqual([]);
  });
});

describe('when a bot works', () => {
  const at = (schedules: BotView['triggers']['schedules']) => ({ manual: true, schedules });

  it('reads the hour however it is written', () => {
    expect(readClock('9:00')).toBe(540);
    expect(readClock('9')).toBe(540);
    expect(readClock('18h30')).toBe(1110);
    expect(readClock('6:30 pm')).toBe(1110);
    expect(readClock('12 am')).toBe(0);
    for (const wrong of ['', '24:00', '9:60', '13 pm', 'noon']) expect(readClock(wrong)).toBeNull();
  });

  it('turns the choice into the schedule the computer keeps, and back', () => {
    for (const rhythm of ['daily', 'weekdays'] as const) expect(timingOf(triggersFor({ rhythm, at: 450 }, at([])))).toEqual({ rhythm, at: 450 });
    expect(triggersFor({ rhythm: 'hourly', at: 450 }, at([]))).toEqual(at([{ kind: 'every', hours: 1 }]));
    expect(triggersFor({ rhythm: 'asked', at: 450 }, { manual: false, schedules: [{ kind: 'daily', at: 1 }] })).toEqual(at([]));
  });

  it('keeps a schedule of its own that the choices cannot say', () => {
    const own = at([{ kind: 'daily', at: 60 }, { kind: 'every', hours: 6 }]);
    expect(timingOf(own).rhythm).toBe('own');
    expect(timingOf(at([{ kind: 'every', hours: 6 }])).rhythm).toBe('own');
    expect(triggersFor(timingOf(own), own)).toBe(own);
  });

  it('changes a bot only when the computer tells all of it, and sends all of it back', () => {
    const old = bot();
    expect(editable(old)).toBe(false);
    const full = bot({ memory: true, missed: 'skip' as never, connectors: ['github'], dailyCap: 5, model: 'opus' });
    expect(editable(full)).toBe(true);
    expect(draftOf(full)).toEqual({ name: 'Nightly', instructions: 'update deps', agent: 'claude', model: 'opus', effort: null, folder: '/w', memory: true, autonomy: 'askBefore', triggers: { manual: true, schedules: [] }, connectors: ['github'], dailyCap: 5, missed: 'skip', check: null });
    const { source, sent } = fake('0.2.80');
    const feed = new BotsFeed(source);
    feed.update(2, { ...draftOf(full), name: 'Morning' });
    feed.remove(3);
    expect(sent).toEqual([{ type: 'updateBot', id: 2, bot: { ...draftOf(full), name: 'Morning' } }, { type: 'deleteBot', id: 3 }]);
    feed.dispose();
  });
});

describe('the chat of a bot', () => {
  it('blocks the send while the bot is thinking, while sending, when empty or too long', () => {
    const idle = [message()];
    const busy = [message({ author: 'user' }), message({ id: 2, status: 'thinking', text: '' })];
    expect(thinkingIn(busy)).toBe(true);
    expect(thinkingIn(idle)).toBe(false);
    expect(thinkingIn(null)).toBe(false);
    expect(canSay(idle, false, 'hello')).toBe(true);
    expect(canSay(null, false, 'hello')).toBe(true);
    expect(canSay(busy, false, 'hello')).toBe(false);
    expect(canSay(idle, true, 'hello')).toBe(false);
    expect(canSay(idle, false, '   ')).toBe(false);
    expect(canSay(idle, false, 'a'.repeat(MAX_SAY_CHARS))).toBe(true);
    expect(canSay(idle, false, 'a'.repeat(MAX_SAY_CHARS + 1))).toBe(false);
  });
});

describe('the feed of the bots', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('never asks an old desktop, which would not answer', () => {
    const { source, sent } = fake('0.2.62');
    const feed = new BotsFeed(source);
    feed.prefetch();
    feed.open();
    feed.pick(2, 'chat');
    feed.act('runBot', 2);
    expect(sent).toEqual([{ type: 'runBot', id: 2 }]);
    expect(feed.capable()).toBe(false);
    expect(feed.store.get().screen).toBeNull();
  });

  it('prefetches the list for the entry without opening the screen', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.prefetch();
    expect(sent).toEqual([{ type: 'bots' }]);
    hear({ type: 'bots', bots: [bot({ waiting: 3 })] });
    expect(feed.store.get()).toMatchObject({ screen: null, status: 'ready' });
    expect(needsApproval(feed.store.get().bots)).toHaveLength(1);
  });

  it('opens the list, fails when nothing answers and recovers on retry', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.open();
    expect(sent).toEqual([{ type: 'bots' }, { type: 'groups' }, { type: 'telegram' }]);
    expect(feed.store.get()).toMatchObject({ screen: 'list', status: 'loading' });
    jest.advanceTimersByTime(BOTS_WAIT_MS);
    expect(feed.store.get().status).toBe('error');
    feed.retry();
    expect(feed.store.get().status).toBe('loading');
    hear({ type: 'bots', bots: [bot()] });
    expect(feed.store.get().status).toBe('ready');
    jest.advanceTimersByTime(BOTS_WAIT_MS);
    expect(feed.store.get().status).toBe('ready');
  });

  it('turns an error notice into the error state only while loading', () => {
    const { source, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    hear({ type: 'notice', text: 'x', tone: 'error' });
    expect(feed.store.get().status).toBe('loading');
    feed.open();
    hear({ type: 'notice', text: 'x', tone: 'info' });
    expect(feed.store.get().status).toBe('loading');
    hear({ type: 'notice', text: 'x', tone: 'error' });
    expect(feed.store.get().status).toBe('error');
  });

  it('asks the bot and its chat when one is picked, and ignores the replies of another', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    hear({ type: 'bots', bots: [bot(), bot({ id: 3, name: 'Other' })] });
    feed.pick(2, 'chat');
    expect(sent).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }, { type: 'botChat', id: 2, limit: 50 }]);
    hear(viewOf(bot({ spentToday: 5 })));
    expect(feed.store.get().detail?.spentToday).toBe(5);
    hear(viewOf(bot({ id: 3, name: 'Other', spentToday: 9 })));
    expect(feed.store.get().detail?.id).toBe(2);
    expect(feed.store.get().bots?.find(item => item.id === 3)?.spentToday).toBe(9);
    hear({ type: 'botChat', id: 3, messages: [message({ text: 'stale' })] });
    expect(feed.store.get().chat).toBeNull();
    hear({ type: 'botChat', id: 2, messages: [message({ text: 'fresh' })] });
    expect(feed.store.get().chat?.[0].text).toBe('fresh');
  });

  it('sends approve and deny with the id and refreshes soon after', () => {
    const { source, sent } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'approval');
    sent.length = 0;
    feed.act('approveBot', 2);
    feed.act('denyBot', 2);
    expect(sent).toEqual([{ type: 'approveBot', id: 2 }, { type: 'denyBot', id: 2 }]);
    jest.advanceTimersByTime(BOTS_REFRESH_MS);
    expect(sent.slice(2)).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }]);
  });

  it('sends a message once, shows it at once and stays blocked until the bot answers', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'chat');
    hear({ type: 'botChat', id: 2, messages: [message()] });
    sent.length = 0;
    expect(feed.say('  ')).toBe(false);
    expect(feed.say(' hello ')).toBe(true);
    expect(sent).toEqual([{ type: 'botSay', id: 2, text: 'hello' }]);
    expect(feed.store.get().sending).toBe(true);
    expect(feed.store.get().chat?.map(item => item.text)).toEqual(['hi', 'hello']);
    expect(feed.say('again')).toBe(false);
    expect(sent).toHaveLength(1);
    hear({ type: 'botChat', id: 2, messages: [message(), message({ id: 2, author: 'user', text: 'hello' }), message({ id: 3, text: 'answer' })] });
    expect(feed.store.get().sending).toBe(false);
    expect(feed.say('again')).toBe(true);
  });

  it('keeps the input blocked while the chat has a thinking message and frees it after the wait', () => {
    const { source, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'chat');
    hear({ type: 'botChat', id: 2, messages: [message({ id: 2, status: 'thinking', text: '' })] });
    expect(feed.say('hello')).toBe(false);
    hear({ type: 'botChat', id: 2, messages: [message()] });
    expect(feed.say('hello')).toBe(true);
    jest.advanceTimersByTime(SAY_WAIT_MS);
    expect(feed.store.get().sending).toBe(false);
  });

  it('frees the input and reloads the chat when the desktop refuses the message', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'chat');
    hear({ type: 'bots', bots: [bot()] });
    feed.say('hello');
    sent.length = 0;
    hear({ type: 'notice', text: 'over the cap', tone: 'warn' });
    expect(feed.store.get().sending).toBe(false);
    expect(sent).toContainEqual({ type: 'botChat', id: 2, limit: 50 });
  });

  it('polls while open, steps back to the list and stops when closed', () => {
    const { source, sent } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'history');
    sent.length = 0;
    jest.advanceTimersByTime(BOTS_POLL_MS);
    expect(sent).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }]);
    feed.show('chat');
    expect(feed.store.get()).toMatchObject({ screen: 'chat', selected: 2 });
    feed.back();
    expect(feed.store.get()).toMatchObject({ screen: 'list', selected: null });
    feed.back();
    expect(feed.store.get().screen).toBeNull();
    sent.length = 0;
    jest.advanceTimersByTime(BOTS_POLL_MS * 3);
    expect(sent).toEqual([]);
  });

  it('stops polling while the app is in the background and asks again when it returns', () => {
    let changeApp: (state: string) => void = () => {};
    const removed = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, handler: (state: string) => void) => {
      changeApp = handler;
      return { remove: removed };
    }) as never);
    const { source, sent } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'history');
    changeApp('background');
    sent.length = 0;
    jest.advanceTimersByTime(BOTS_POLL_MS * 3);
    expect(sent).toEqual([]);
    changeApp('active');
    expect(sent).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }]);
    sent.length = 0;
    jest.advanceTimersByTime(BOTS_POLL_MS);
    expect(sent).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }]);
    feed.close();
    changeApp('background');
    changeApp('active');
    sent.length = 0;
    jest.advanceTimersByTime(BOTS_POLL_MS * 3);
    expect(sent).toEqual([]);
    feed.dispose();
    expect(removed).toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('clears the chat of the selected bot and stops listening when disposed', () => {
    const { source, sent, listening } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.clearChat();
    expect(sent).toEqual([]);
    feed.pick(2, 'chat');
    sent.length = 0;
    feed.clearChat();
    expect(sent).toEqual([{ type: 'botChatClear', id: 2 }]);
    feed.dispose();
    expect(listening()).toBe(false);
  });
});

describe('the triggers and the Telegram channel of the bots', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const telegram = (extra: Partial<Extract<BridgeMsg, { type: 'telegram' }>> = {}): BridgeMsg => ({ type: 'telegram', configured: true, enabled: true, username: 'octo_bot', defaultBot: 2, approvals: true, contacts: [], ...extra });

  it('names what started a run, and nothing for a run from before the field', () => {
    expect((['manual', 'schedule', 'webhook', 'telegram'] as const).map(trigger => startedBy(run({ trigger })))).toEqual(['you asked', 'on time', 'by its web link', 'by Telegram']);
    expect(startedBy(run())).toBeNull();
    expect(startedBy(run({ trigger: null }))).toBeNull();
    expect(startedBy(run({ trigger: 'constructor' as never }))).toBeNull();
    expect(runLine(run({ result: 'skippedCheck', trigger: 'webhook' }))).toEqual({ text: 'Did not run, nothing new', tone: 'muted' });
  });

  it('reads the check of a bot', () => {
    expect(checkLine(bot())).toBeNull();
    expect(checkLine(bot({ check: { command: './watch.sh', timeoutSecs: 90 } }))).toBe('./watch.sh');
  });

  it('only ever asks the core to turn a webhook off, since it refuses to turn one on or rotate it from a phone', () => {
    expect(webhookOffMessage(2)).toEqual({ type: 'setBotWebhook', id: 2, action: 'off' });
    const { source, sent } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'history');
    sent.length = 0;
    feed.turnWebhookOff(2);
    expect(sent).toEqual([{ type: 'setBotWebhook', id: 2, action: 'off' }]);
    jest.advanceTimersByTime(BOTS_REFRESH_MS);
    expect(sent.slice(1)).toEqual([{ type: 'bots' }, { type: 'bot', id: 2 }]);
    const core = jest.requireActual<{ readFileSync(path: string, encoding: 'utf8'): string }>('fs').readFileSync(jest.requireActual<{ join(...segments: string[]): string }>('path').join(__dirname, '..', '..', 'src', 'pwa', 'actions.rs'), 'utf8');
    expect(core).toContain('PhoneMsg::SetBotWebhook { action, .. } if origin == Origin::Remote && action != WebhookAction::Off');
    expect(core).toContain('PhoneMsg::SetTelegramToken { .. } | PhoneMsg::TelegramLink if origin == Origin::Remote');
  });

  it('asks Telegram with the list, keeps its state and sends only what changed', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.open();
    expect(sent).toContainEqual({ type: 'telegram' });
    expect(feed.store.get().telegram).toBeNull();
    hear(telegram({ problem: 'unreachable' }));
    expect(feed.store.get().telegram).toMatchObject({ configured: true, enabled: true, username: 'octo_bot', defaultBot: 2, problem: 'unreachable' });
    expect(feed.store.get().telegram).not.toHaveProperty('type');
    sent.length = 0;
    feed.setTelegram({ enabled: false });
    feed.setTelegram({ defaultBot: 3 });
    expect(sent).toEqual([{ type: 'setTelegram', enabled: false }, { type: 'setTelegram', defaultBot: 3 }]);
    expect(telegramChange({})).toEqual({ type: 'setTelegram' });
    feed.close();
  });

  it('does not ask Telegram from the other screens or from an old desktop', () => {
    const { source, sent } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.pick(2, 'history');
    expect(sent).not.toContainEqual({ type: 'telegram' });
    const old = fake('0.2.62');
    const stale = new BotsFeed(old.source);
    stale.open();
    expect(old.sent).toEqual([]);
    feed.close();
  });

  it('reads Telegram only from its own reply and writes its line', () => {
    expect(readTelegram({ type: 'bots', bots: [] })).toBeNull();
    expect(readTelegram({ type: 'telegram' } as BridgeMsg)).toBeNull();
    expect(readTelegram({ ...telegram(), contacts: undefined } as unknown as BridgeMsg)?.contacts).toEqual([]);
    expect(telegramLine(readTelegram(telegram({ configured: false, enabled: false, username: '' })))).toEqual({ text: 'Set it up on the computer', tone: 'muted' });
    expect(telegramLine(readTelegram(telegram()))).toEqual({ text: '@octo_bot', tone: 'muted' });
    expect(telegramLine(readTelegram(telegram({ enabled: false })))).toEqual({ text: 'Off', tone: 'muted' });
    expect(telegramLine(readTelegram(telegram({ problem: 'unreachable' })))).toEqual({ text: 'unreachable', tone: 'waiting' });
  });

});

function template(extra: Partial<Template> = {}): Template {
  return { id: 'pr-review-digest', name: 'PR review digest', category: 'engineering', description: 'Each morning.', instructions: 'Do it.', schedule: { kind: 'weekdays', days: [1, 2, 3, 4, 5], at: 540 }, autonomy: 'askBefore', connectors: ['github'], avatarSeed: 'pr-digest', avatarColor: '#3b93f0', ...extra };
}

function drafted(extra: Partial<BotDraftBody> = {}): BotDraftBody {
  return { name: 'PR review digest', instructions: 'Do it.', agent: 'claude', folder: '/w', autonomy: 'askBefore', triggers: { manual: true, schedules: [] }, ...extra };
}

describe('the templates and the draft of a bot on the phone', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('builds the requests of the core with the folder trimmed', () => {
    expect(draftFromTemplateMessage('pr-review-digest', ' /w ', 'claude')).toEqual({ type: 'draftFromTemplate', template: 'pr-review-digest', folder: '/w', agent: 'claude' });
    expect(draftFromSentenceMessage(' watch my PRs ', '/w', 'codex')).toEqual({ type: 'draftFromSentence', sentence: 'watch my PRs', folder: '/w', agent: 'codex' });
  });

  it('reads the replies and filters by category', () => {
    expect(readTemplates({ type: 'botTemplates', templates: [template()] })).toHaveLength(1);
    expect(readTemplates({ type: 'bots', bots: [] })).toBeNull();
    expect(readDraft({ type: 'botDraft', draft: drafted(), notes: ['off'] })).toEqual({ draft: drafted(), notes: ['off'] });
    const all = [template(), template({ id: 'b', category: 'ops' })];
    expect(filterTemplates(all, ALL_TEMPLATES)).toHaveLength(2);
    expect(filterTemplates(all, 'ops').map(item => item.id)).toEqual(['b']);
  });

  it('describes a template line and the recent folders without repeats', () => {
    expect(templateLine(template())).toBe('Weekdays, 9:00');
    expect(templateLine(template({ schedule: null, autonomy: 'folderOnly' }))).toBe('Only when you ask');
    expect(recentFolders([{ cwd: '/a' }, { cwd: '/b' }, { cwd: '/a' }])).toEqual(['/a', '/b']);
  });

  it('says how much a bot may do without asking', () => {
    expect(autonomyText({ effectiveAutonomy: 'askBefore' })).toBe('Asks you before it acts');
    expect(autonomyText({ effectiveAutonomy: 'folderOnly' })).toBe('Works only inside its folder');
    expect(autonomyText({ effectiveAutonomy: 'fullAccess' })).toBe('Does everything without asking');
  });

  it('bounds the sentence and needs a folder', () => {
    expect(canDescribe('watch', '/w', false)).toBe(true);
    expect(canDescribe('  ', '/w', false)).toBe(false);
    expect(canDescribe('watch', ' ', false)).toBe(false);
    expect(canDescribe('x'.repeat(1001), '/w', false)).toBe(false);
    expect(canDescribe('watch', '/w', true)).toBe(false);
  });

  it('keeps a bot installed from a template turned off and gives it the mascot', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.install(template(), '/w', 'claude');
    expect(sent).toEqual([{ type: 'draftFromTemplate', template: 'pr-review-digest', folder: '/w', agent: 'claude' }]);
    hear({ type: 'botDraft', draft: drafted(), notes: [] });
    expect(sent[1]).toEqual({ type: 'saveBot', bot: drafted(), off: true });
    hear(viewOf(bot({ id: 9, name: 'PR review digest' })));
    expect(sent.slice(2, 3)).toEqual([{ type: 'setBotAvatar', id: 9, seed: 'pr-digest', color: '#3b93f0' }]);
    expect(feed.store.get()).toMatchObject({ installing: null, drafting: false });
  });

  it('only gives the saved bot its mascot because the save already left it off', () => {
    expect(afterSaveMessages(4, { avatarSeed: 's', avatarColor: null })).toEqual([{ type: 'setBotAvatar', id: 4, seed: 's', color: null }]);
  });

  it('shows the draft of a sentence for review and saves it off only on confirmation', () => {
    const { source, sent, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.describe('watch my PRs', '/w', 'claude');
    expect(feed.store.get().drafting).toBe(true);
    hear({ type: 'botDraft', draft: drafted(), notes: ['Review the schedule'] });
    expect(feed.store.get()).toMatchObject({ drafting: false, draft: { notes: ['Review the schedule'] } });
    expect(sent).toHaveLength(1);
    feed.saveDraft();
    expect(sent[1]).toEqual({ type: 'saveBot', bot: drafted(), off: true });
    hear(viewOf(bot({ id: 7, name: 'PR review digest' })));
    expect(sent[2]).toMatchObject({ type: 'setBotAvatar', id: 7 });
    expect(sent.some(item => item.type === 'pauseBot')).toBe(false);
  });

  it('turns an error or a silent engine into a problem that keeps the sentence', () => {
    const { source, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.describe('watch my PRs', '/w', 'claude');
    hear({ type: 'notice', tone: 'error', text: 'claude: the engine failed' });
    expect(feed.store.get()).toMatchObject({ drafting: false, draftProblem: true });
    feed.describe('watch my PRs', '/w', 'claude');
    jest.advanceTimersByTime(DRAFT_WAIT_MS);
    expect(feed.store.get()).toMatchObject({ drafting: false, draftProblem: true });
  });

  it('keeps drafting when an unrelated notice arrives and clears the install when the save is refused', () => {
    const { source, hear } = fake('0.2.63');
    const feed = new BotsFeed(source);
    feed.describe('watch my PRs', '/w', 'claude');
    hear({ type: 'notice', tone: 'warn', text: 'that session no longer exists' });
    expect(feed.store.get()).toMatchObject({ drafting: true, draftProblem: false });
    hear({ type: 'notice', tone: 'warn', text: 'Another draft is still being written. Try again in a moment.' });
    expect(feed.store.get()).toMatchObject({ drafting: false, draftProblem: true });
    feed.install(template(), '/w', 'claude');
    hear({ type: 'botDraft', draft: drafted(), notes: [] });
    expect(feed.store.get().installing).not.toBeNull();
    hear({ type: 'notice', tone: 'warn', text: 'there is already a bot with that name' });
    expect(feed.store.get().installing).toBeNull();
  });

  it('knows the notices of the core that end a draft', () => {
    for (const text of ['describe the bot you want in a sentence', 'the agent did not answer with a bot description', 'the agent proposed a schedule that does not fit: it has no time', 'Another draft is still being written. Try again in a moment.', 'claude did not answer within 60 s', 'codex: no credits', 'give the bot a name', 'that template does not exist']) {
      expect(isDraftProblem(text, text.startsWith('codex') ? 'codex' : 'claude')).toBe(true);
    }
    for (const text of ['that session no longer exists', 'the bot did not answer in time', 'there is already a bot with that name']) expect(isDraftProblem(text, 'claude')).toBe(false);
    expect(isDraftProblem('claude: failed', null)).toBe(false);
  });

  it('opens the templates only on a desktop that answers and asks for them once', () => {
    const old = fake('0.2.62');
    new BotsFeed(old.source).openTemplates();
    expect(old.sent).toEqual([]);
    const { source, sent } = fake('0.2.63');
    new BotsFeed(source).openTemplates();
    expect(sent.filter(item => item.type === 'botTemplates')).toHaveLength(1);
  });
});
