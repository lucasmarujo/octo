import type { DeviceLink } from './link';
import type { BridgeMsg, FlowSummary, Tone } from './protocol';
import { Store } from './store';

export type FlowAsk = {
  flow: number;
  name: string;
  run: number;
  block: number;
  interrupted: boolean;
  question: string;
};

type Source = Pick<DeviceLink, 'send' | 'listen'>;

const REFUSED: Tone[] = ['warn', 'error'];
const NO_QUESTION = 'It waits for your OK to go on';

export function flowAsks(flows: FlowSummary[] | undefined): FlowAsk[] {
  return (flows || []).flatMap(({ id, name, run }) => {
    if (!run || run.state !== 'running' || run.asking === null || run.asking === undefined) return [];
    return [{ flow: id, name, run: run.id, block: run.asking, interrupted: run.interrupted === true, question: '' }];
  });
}

export function askKey(ask: FlowAsk): string {
  return `f${ask.flow}:${ask.run}:${ask.block}:${ask.interrupted}`;
}

export function flowLine(ask: FlowAsk): string {
  if (ask.interrupted) return ask.question ? `Stopped in the middle of ${ask.question}` : 'Stopped in the middle';
  return ask.question || NO_QUESTION;
}

export function flowChoices(ask: FlowAsk): { no: string; yes: string } {
  return ask.interrupted ? { no: 'Stop it', yes: 'Run it again' } : { no: 'No', yes: 'Yes, go on' };
}

export class FlowsFeed {
  readonly store = new Store<FlowAsk[]>([]);
  private answered = new Set<string>();
  private readonly unlisten: () => void;

  constructor(private readonly link: Source) {
    this.unlisten = link.listen(message => this.hear(message));
  }

  answer(ask: FlowAsk, allow: boolean): void {
    this.answered.add(askKey(ask));
    this.link.send({ type: 'answerFlow', id: ask.flow, block: ask.block, allow, note: '' });
    this.store.update(asks => asks.filter(item => askKey(item) !== askKey(ask)));
  }

  dispose(): void {
    this.unlisten();
  }

  private hear(message: BridgeMsg): void {
    if (message.type === 'welcome' || (message.type === 'notice' && REFUSED.includes(message.tone))) this.answered.clear();
    if (message.type === 'state') this.sync(message.flows);
    if (message.type === 'flow') {
      const { flow } = message;
      this.store.update(asks =>
        asks.map(ask => {
          if (ask.flow !== flow.id) return ask;
          const block = flow.blocks.find(item => item.id === ask.block);
          return { ...ask, question: (ask.interrupted ? block?.name : block?.question || block?.name) || '' };
        }),
      );
    }
  }

  private sync(flows: FlowSummary[] | undefined): void {
    const now = flowAsks(flows);
    const keys = new Set(now.map(askKey));
    this.answered = new Set([...this.answered].filter(key => keys.has(key)));
    const known = new Map(this.store.get().map(ask => [askKey(ask), ask]));
    const next = now.filter(ask => !this.answered.has(askKey(ask)));
    if (next.length === known.size && next.every(ask => known.has(askKey(ask)))) return;
    this.store.set(next.map(ask => known.get(askKey(ask)) || ask));
    for (const ask of next) if (!known.has(askKey(ask))) this.link.send({ type: 'flow', id: ask.flow });
  }
}
