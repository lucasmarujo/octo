import { Linking, StyleSheet, View } from 'react-native';

import { devices } from '../../core/devices';
import type { LinkPhase } from '../../core/link';
import { useSelect } from '../../core/store';
import { openComputers } from '../../sheets/Computers';
import { askForget } from '../../sheets/Computer';
import { useHere, usePhase } from '../../shell/Here';
import { useTheme } from '../../theme/ThemeContext';
import { Button } from '../../ui/Button';
import type { IconName } from '../../ui/Icon';
import { Icon } from '../../ui/Icon';
import { Hero, HeroIcon } from './Hero';
import { scanCode } from './pair';

type Block = 'unpaired' | 'replaced' | 'outdated';

type Words = {
  icon: IconName;
  title: (name: string) => string;
  text: string;
};

const GLYPH = 40;
const DOWNLOAD = 'https://octo.marujo.dev';

const WORDS: Record<Block, Words> = {
  unpaired: { icon: 'computer', title: name => `${name} forgot this phone`, text: 'Someone made a new code there. Scan it once and everything comes back.' },
  replaced: { icon: 'phone', title: name => `${name} is open on another phone`, text: 'Only one phone at a time can use the same code.' },
  outdated: { icon: 'computer', title: name => `${name} needs an update`, text: 'This app and Octo on that computer speak different versions. Update both.' },
};

export function blockOf(phase: LinkPhase): Block | null {
  return phase === 'unpaired' || phase === 'replaced' || phase === 'outdated' ? phase : null;
}

export function Blocked() {
  const t = useTheme();
  const { device, link } = useHere();
  const many = useSelect(devices, list => list.length > 1);
  const block = blockOf(usePhase());
  if (!block) return null;
  const words = WORDS[block];
  return (
    <View style={StyleSheet.absoluteFill}>
      <Hero
        art={
          <HeroIcon color={t.surfaceRaised}>
            <Icon name={words.icon} size={GLYPH} color={t.textMuted} />
          </HeroIcon>
        }
        title={words.title(device.name)}
        text={words.text}>
        {block === 'unpaired' ? <Button kind="primary" icon="scan" text="Scan the new code" onPress={() => scanCode(device.id)} /> : null}
        {block === 'replaced' ? <Button kind="primary" text="Use it here" onPress={() => link.retryNow()} /> : null}
        {block === 'outdated' ? (
          <>
            <Button kind="primary" text="Try again" onPress={() => link.retryNow()} />
            <Button text="Get the new Octo" onPress={() => Linking.openURL(DOWNLOAD).catch(() => undefined)} />
          </>
        ) : null}
        {many ? <Button text="Look at another computer" onPress={() => openComputers()} /> : null}
        <Button text="Remove this computer" onPress={() => askForget(device)} />
      </Hero>
    </View>
  );
}
