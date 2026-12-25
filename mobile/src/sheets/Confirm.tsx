import type { Ask } from '../core/agents';
import { Button } from '../ui/Button';
import { closeSheet, openSheet } from '../ui/Sheet';

type Options = {
  stay?: string;
  kind?: 'lost' | 'primary' | 'warn';
};

const STAY = 'Keep it';

export function openConfirm(ask: Ask, done: () => void, { stay = STAY, kind = 'lost' }: Options = {}): void {
  const act = (
    <Button
      key="act"
      kind={kind}
      text={ask.action}
      onPress={() => {
        closeSheet();
        done();
      }}
    />
  );
  const keep = <Button key="keep" kind={kind === 'warn' ? 'primary' : 'plain'} text={stay} onPress={closeSheet} />;
  openSheet({ title: ask.title, text: ask.text, foot: kind === 'warn' ? [keep, act] : [act, keep] });
}
