import { flowAsks, flowChoices, flowLine, FlowsFeed } from '../src/core/flows';
import type { Heard } from '../src/core/link';
import { botTarget, flowTarget, planTarget, pushTarget } from '../src/core/push';
import type { BridgeMsg, FlowSummary, PhoneMsg } from '../src/core/protocol';

const asking = (extra: Partial<NonNullable<FlowSummary['run']>> = {}): FlowSummary => ({ id: 4, name: 'Release', run: { id: 7, state: 'running', asking: 2, interrupted: false, ...extra } });

function feed() {
  const sent: PhoneMsg[] = [];
  let hear: Heard = () => {};
  const made = new FlowsFeed({
    send: message => sent.push(message),
    listen: heard => {
      hear = heard;
      return () => {};
    },
  });
  const say = (message: unknown) => hear(message as BridgeMsg, null);
  return { made, sent, say, state: (...flows: FlowSummary[]) => say({ type: 'state', flows }) };
}

describe('flows that wait for an answer', () => {
  it('are only the running ones that ask, and none on an older desktop', () => {
    expect(flowAsks(undefined)).toEqual([]);
    expect(flowAsks([{ id: 1, name: 'Off', run: null }, asking({ asking: null }), asking({ state: 'done' })])).toEqual([]);
    expect(flowAsks([asking()])).toMatchObject([{ flow: 4, run: 7, block: 2 }]);
  });

  it('read the question once and show it', () => {
    const { made, sent, say, state } = feed();
    state(asking());
    state(asking());
    expect(sent).toEqual([{ type: 'flow', id: 4 }]);
    expect(flowLine(made.store.get()[0])).toBe('It waits for your OK to go on');
    say({ type: 'flow', flow: { id: 4, name: 'Release', blocks: [{ id: 2, name: 'Check', question: 'Publish it?' }] } });
    expect(flowLine(made.store.get()[0])).toBe('Publish it?');
  });

  it('leave as soon as they are answered, and come back for the next question', () => {
    const { made, sent, state } = feed();
    state(asking());
    made.answer(made.store.get()[0], true);
    expect(sent.at(-1)).toEqual({ type: 'answerFlow', id: 4, block: 2, allow: true, note: '' });
    state(asking());
    expect(made.store.get()).toEqual([]);
    state(asking({ asking: 5 }));
    expect(made.store.get()).toHaveLength(1);
  });

  it('offer to run a step again when it was cut off', () => {
    const { made, say, state } = feed();
    state(asking({ interrupted: true }));
    say({ type: 'flow', flow: { id: 4, name: 'Release', blocks: [{ id: 2, name: 'Write notes' }] } });
    const [ask] = made.store.get();
    expect(flowLine(ask)).toBe('Stopped in the middle of Write notes');
    expect(flowChoices(ask)).toEqual({ no: 'Stop it', yes: 'Run it again' });
  });
});

describe('what a notification opens', () => {
  it('tells an agent, a bot, a flow and a plan apart', () => {
    const readers = [pushTarget, botTarget, flowTarget, planTarget];
    const kinds = (data: unknown) => readers.map(read => read(data) !== null);
    expect(kinds({ device: 'd', agent: 1 })).toEqual([true, false, false, false]);
    expect(kinds({ device: 'd', bot: 1 })).toEqual([false, true, false, false]);
    expect(kinds({ device: 'd', flow: 1 })).toEqual([false, false, true, false]);
    expect(kinds({ device: 'd', plan: 'claude' })).toEqual([false, false, false, true]);
    expect(kinds(null)).toEqual([false, false, false, false]);
  });
});
