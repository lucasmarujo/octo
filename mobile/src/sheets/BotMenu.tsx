import * as Clipboard from 'expo-clipboard';
import { StyleSheet, Text, View } from 'react-native';

import { title } from '../core/agents';
import { autonomyText, capLine, checkLine, draftOf, editable, removeBotAsk } from '../core/bots';
import { home, write } from '../core/nav';
import type { BotView } from '../core/protocol';
import { useSelect } from '../core/store';
import { tidyPath } from '../core/task';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { mono, sans } from '../theme/type';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';
import { toast } from '../ui/Toast';
import { openConfirm } from './Confirm';
import { openWhen } from './When';

const MICRO = 1_000_000;
const MONEY = /^\$?\s*(\d+(?:[.,]\d{1,2})?)$/;

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    check: { borderRadius: 18, backgroundColor: t.termBg, paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
    checkText: { ...mono(14, 400, 20), color: t.termFg },
    note: { ...sans(15, 400, 20), color: t.textMuted },
  });

export function readMoney(text: string): number | null {
  const found = MONEY.exec(text.trim());
  if (!found) return null;
  const dollars = Number(found[1].replace(',', '.'));
  return dollars > 0 ? Math.round(dollars * MICRO) : null;
}

function Body({ scope, id }: { scope: HereScope; id: number }) {
  const s = useStyles(styles);
  const feed = scope.bots;
  const bot = useSelect(feed.store, state => state.bots?.find(item => item.id === id) || null);
  if (!bot) return null;
  const can = editable(bot);
  const check = checkLine(bot);
  const copy = (url: string) =>
    Clipboard.setStringAsync(url).then(
      () => toast('Copied', 'success'),
      () => toast('Could not copy the link', 'error'),
    );
  const rename = () => {
    closeSheet();
    write({ title: 'Rename', initial: bot.name, max: 40, done: name => feed.update(id, { ...draftOf(bot), name }) });
  };
  const change = () => {
    closeSheet();
    write({ title: 'What does it do?', long: true, initial: bot.instructions, done: instructions => feed.update(id, { ...draftOf(bot), instructions }) });
  };
  const limit = () => {
    closeSheet();
    write({
      title: 'Limit per day',
      keyboard: 'decimal-pad',
      empty: true,
      initial: bot.dailyCap ? String(bot.dailyCap / MICRO) : '',
      placeholder: '2',
      hint: 'In dollars. When it gets there it rests until the next day. Empty means no limit.',
      done: text => {
        const dailyCap = text ? readMoney(text) : null;
        if (text && dailyCap === null) return 'Write a number, such as 2 or 0.50.';
        feed.update(id, { ...draftOf(bot), dailyCap });
        return undefined;
      },
    });
  };
  return (
    <View style={s.all}>
      <Menu>
        {can ? <Item icon="clock" text="When it works" onPress={() => openWhen(scope, bot)} /> : null}
        {can ? <Item icon="pencil" text="What it does" onPress={change} /> : null}
        {can ? <Item icon="bot" text="Rename" onPress={rename} /> : null}
        <Item icon="money" text="Limit per day" detail={capLine(bot)} onPress={can ? limit : undefined} />
        {bot.webhook ? <Item icon="plug" text="Web link that starts it" detail={bot.webhook.url ? 'Tap to copy' : 'Works when remote access is on'} onPress={bot.webhook.url ? () => copy(bot.webhook!.url!) : undefined} /> : null}
        {bot.webhook ? <Item icon="close" text="Turn that link off" onPress={() => openConfirm({ title: 'Turn the link off?', text: 'What uses it stops starting this bot. You can make a new one on the computer.', action: 'Turn it off' }, () => feed.turnWebhookOff(id))} /> : null}
        <Item
          icon="trash"
          danger
          text="Remove"
          onPress={() =>
            openConfirm(removeBotAsk(bot), () => {
              feed.remove(id);
              home('bots');
            })
          }
        />
      </Menu>
      {check ? (
        <View style={s.check}>
          <Text style={s.note}>Before each run it checks</Text>
          <Text style={s.checkText} selectable>
            {check}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function openBotMenu(scope: HereScope, bot: BotView): void {
  openSheet({ title: bot.name, text: `${title(bot.agent)} in ${tidyPath(bot.folder)}. ${autonomyText(bot)}.`, content: <Body scope={scope} id={bot.id} /> });
}
