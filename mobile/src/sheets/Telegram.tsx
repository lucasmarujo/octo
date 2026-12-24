import { StyleSheet, Text, View } from 'react-native';

import { useStore } from '../core/store';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { ToggleRow } from '../ui/Card';
import { Mascot } from '../ui/Mascot';
import { Item, Menu } from '../ui/Menu';
import { openSheet } from '../ui/Sheet';

const FACE = 28;

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    head: { ...sans(15, 600, 20), color: t.text },
  });

function Body({ scope }: { scope: HereScope }) {
  const s = useStyles(styles);
  const { telegram, bots } = useStore(scope.bots.store);
  if (!telegram) return null;
  return (
    <View style={s.all}>
      <ToggleRow last title="Talk to them there" text={telegram.username ? `@${telegram.username}` : null} on={telegram.enabled} flip={enabled => scope.bots.setTelegram({ enabled })} />
      {bots && bots.length ? (
        <View>
          <Text style={s.head}>Who answers when you do not say a name?</Text>
          <Menu>
            {bots.map(bot => (
              <Item key={bot.id} lead={<Mascot bot={bot} mood="idle" size={FACE} />} text={bot.name} tick={telegram.defaultBot === bot.id} onPress={() => scope.bots.setTelegram({ defaultBot: bot.id })} />
            ))}
          </Menu>
        </View>
      ) : null}
    </View>
  );
}

export function openTelegram(scope: HereScope): void {
  openSheet({ title: 'Telegram', text: 'Your bots can answer you there too.', content: <Body scope={scope} /> });
}
