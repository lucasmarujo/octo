import { StyleSheet, Text } from 'react-native';

import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Brand } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Hero } from './Hero';
import { pasteLink, scanCode } from './pair';

const ART = 112;

const styles = (t: Theme) => StyleSheet.create({ note: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center', paddingTop: 10 } });

export function Welcome() {
  const s = useStyles(styles);
  return (
    <Hero big art={<Brand mood="idle" size={ART} />} title="Your agents, in your pocket." text="See what they are doing and answer when they need you.">
      <Button kind="primary" icon="scan" text="Scan the code" onPress={() => scanCode()} />
      <Button text="Paste a link" onPress={() => pasteLink()} />
      <Text style={s.note}>Open Octo on your computer to get the code</Text>
    </Hero>
  );
}
