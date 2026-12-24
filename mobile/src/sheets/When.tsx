import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Rhythm, Timing } from '../core/bots';
import { clockText, draftOf, readClock, timingOf, triggersFor, triggerText } from '../core/bots';
import type { BotView } from '../core/protocol';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Button } from '../ui/Button';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';

const RHYTHMS: { rhythm: Rhythm; text: string }[] = [
  { rhythm: 'daily', text: 'Every day' },
  { rhythm: 'weekdays', text: 'Weekdays' },
  { rhythm: 'hourly', text: 'Every hour' },
  { rhythm: 'asked', text: 'Only when I ask' },
];

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    time: { flexDirection: 'row', alignItems: 'center', height: 64, borderRadius: 22, paddingLeft: 18, paddingRight: 8, backgroundColor: t.surfaceRaised },
    at: { ...sans(17, 600, 22), color: t.text, flex: 1 },
    input: { ...sans(22, 600, 28), minWidth: 92, height: 48, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 0, textAlign: 'center', color: t.text, backgroundColor: t.surface },
    wrong: { color: t.lost },
  });

function Body({ scope, bot }: { scope: HereScope; bot: BotView }) {
  const t = useTheme();
  const s = useStyles(styles);
  const [timing, setTiming] = useState<Timing>(() => timingOf(bot.triggers));
  const [clock, setClock] = useState(clockText(timing.at));
  const at = readClock(clock);
  const timed = timing.rhythm === 'daily' || timing.rhythm === 'weekdays';
  const save = () => {
    const draft = draftOf(bot);
    scope.bots.update(bot.id, { ...draft, triggers: triggersFor({ rhythm: timing.rhythm, at: at ?? timing.at }, bot.triggers) });
    closeSheet();
  };
  return (
    <View style={s.all}>
      <Menu>
        {timingOf(bot.triggers).rhythm === 'own' ? <Item text={triggerText(bot)} tick={timing.rhythm === 'own'} onPress={() => setTiming({ ...timing, rhythm: 'own' })} /> : null}
        {RHYTHMS.map(({ rhythm, text }) => (
          <Item key={rhythm} text={text} tick={timing.rhythm === rhythm} onPress={() => setTiming({ ...timing, rhythm })} />
        ))}
      </Menu>
      {timed ? (
        <View style={s.time}>
          <Text style={s.at}>At</Text>
          <TextInput style={[s.input, at === null && s.wrong]} value={clock} onChangeText={setClock} selectTextOnFocus keyboardType="numbers-and-punctuation" returnKeyType="done" maxLength={8} selectionColor={t.accent} keyboardAppearance={t.light ? 'light' : 'dark'} accessibilityLabel="time" />
        </View>
      ) : null}
      <Button kind="primary" text="Save" disabled={timed && at === null} onPress={save} />
    </View>
  );
}

export function openWhen(scope: HereScope, bot: BotView): void {
  openSheet({ title: 'When does it work?', content: <Body scope={scope} bot={bot} /> });
}
