import { useEffect, useState } from 'react';

import { devices } from '../../core/devices';
import { buzz } from '../../core/haptics';
import type { DeviceLink } from '../../core/link';
import { pop } from '../../core/nav';
import { syncPush } from '../../core/notifications';
import { push } from '../../core/push';
import { links } from '../../core/runtime';
import { useSelect, useStore } from '../../core/store';
import { mix } from '../../theme/color';
import { useTheme } from '../../theme/ThemeContext';
import { Mark } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { blockOf } from './Blocked';
import { Hero, HeroIcon } from './Hero';

const GLYPH = 44;
const TINT = 18;

function Waiting({ link }: { link: DeviceLink }) {
  const t = useTheme();
  const away = useSelect(link.store, state => state.phase === 'offline');
  return (
    <Hero
      art={<HeroIcon color={t.surfaceRaised}>{away ? <Icon name="offline" size={GLYPH} color={t.textMuted} /> : <Mark size={GLYPH} turning />}</HeroIcon>}
      title={away ? 'Your computer did not answer' : 'Connecting to your computer'}
      text={away ? 'Check that Octo is open there and that it is online.' : 'This takes a few seconds.'}>
      {away ? <Button kind="primary" text="Try again" onPress={() => link.retryNow()} /> : null}
      <Button text="Not now" onPress={() => pop()} />
    </Hero>
  );
}

function Ready({ device }: { device: string }) {
  const t = useTheme();
  const name = useSelect(devices, list => list.find(entry => entry.id === device)?.name || 'Your computer');
  const alerts = useSelect(push, state => state.token !== null);
  const [asking, setAsking] = useState(false);

  useEffect(() => buzz('done'), []);

  const turnOn = () => {
    setAsking(true);
    syncPush(true).finally(() => pop());
  };
  return (
    <Hero
      art={
        <HeroIcon color={mix(t.done, TINT)}>
          <Icon name="check" size={GLYPH} color={t.done} />
        </HeroIcon>
      }
      title={`${name} is connected`}
      text={alerts ? 'You get a ping when an agent needs you or finishes.' : 'Want a ping when an agent needs you or finishes?'}>
      {alerts ? (
        <Button kind="primary" text="See my agents" onPress={() => pop()} />
      ) : (
        <>
          <Button kind="primary" text="Turn on alerts" disabled={asking} onPress={turnOn} />
          <Button text="Not now" onPress={() => pop()} />
        </>
      )}
    </Hero>
  );
}

function Watched({ device, link }: { device: string; link: DeviceLink }) {
  const phase = useSelect(link.store, state => state.phase);
  const [met, setMet] = useState(false);
  const blocked = blockOf(phase) !== null;

  useEffect(() => {
    if (phase === 'live') setMet(true);
    if (blocked) pop();
  }, [phase, blocked]);

  return met ? <Ready device={device} /> : <Waiting link={link} />;
}

export function Connected({ device }: { device: string }) {
  const link = useStore(links.store).get(device);
  return link ? <Watched device={device} link={link} /> : null;
}
