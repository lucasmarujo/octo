import { useEffect, useState } from 'react';

import { devices } from '../../core/devices';
import { buzz } from '../../core/haptics';
import { pop } from '../../core/nav';
import { syncPush } from '../../core/notifications';
import { push } from '../../core/push';
import { useSelect } from '../../core/store';
import { mix } from '../../theme/color';
import { useTheme } from '../../theme/ThemeContext';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Hero, HeroIcon } from './Hero';

const GLYPH = 44;
const TINT = 18;

export function Connected({ device }: { device: string }) {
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
