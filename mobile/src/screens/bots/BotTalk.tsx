import { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { restsText, thinkingIn } from '../../core/bots';
import { pop } from '../../core/nav';
import type { BotMessage } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { PageHead } from '../../ui/Head';
import { useBots, useKept } from './parts';
import { Mine, Room, Theirs } from './Room';

const styles = (t: Theme) => StyleSheet.create({ view: { flex: 1, backgroundColor: t.bg } });
const keyOf = (message: BotMessage, index: number): string => `${index}:${message.author}`;

export function BotTalk({ id }: { id: number }) {
  const s = useStyles(styles);
  const { link, bots: feed } = useHere();
  useBots('chat', id);
  const { bots, chat, sending, selected } = useStore(feed.store);
  const live = useSelect(link.store, state => state.phase === 'live');
  const bot = useKept(bots?.find(item => item.id === id) || null);
  const messages = useKept(selected === id ? chat : null);
  const opened = useRef<number | null>(null);
  if (messages && opened.current === null) opened.current = messages.length;
  const count = messages?.length || 0;
  const name = bot ? bot.name : 'Bot';
  const fresh = opened.current !== null && count > opened.current;
  const draw = useCallback(
    (message: BotMessage, newest: boolean) => {
      if (message.author === 'user') return <Mine>{message.text}</Mine>;
      const busy = message.status === 'thinking';
      return <Theirs bot={bot || { id }} name={name} mood={busy ? 'working' : message.status === 'failed' ? 'failed' : 'idle'} text={busy ? 'Thinking' : message.text} state={busy ? 'busy' : message.status === 'failed' ? 'failed' : 'said'} arrive={newest && fresh} />;
    },
    [bot, id, name, fresh],
  );
  const clear = () => openConfirm({ title: 'Clear the conversation?', text: `${name} forgets what you talked about. What it does stays the same.`, action: 'Clear' }, () => feed.clearChat());
  return (
    <View style={s.view}>
      <PageHead title={name} line={bot ? restsText(bot, link.now()) : undefined} onBack={pop} action={count ? { icon: 'trash', label: 'clear the conversation', run: clear } : undefined} />
      <Room messages={messages} draw={draw} keyOf={keyOf} title={`Talk to ${name}`} text="Ask about what it did, or tell it to do something now." placeholder={live ? 'Message' : 'Reconnecting'} disabled={!live || sending || thinkingIn(messages)} onSend={text => feed.say(text)} />
    </View>
  );
}
