import { useState } from 'react';
import { Linking } from 'react-native';

import { syncPush } from '../../core/notifications';
import { push } from '../../core/push';
import { activities } from '../../core/runtime';
import type { AlertPrefs } from '../../core/settings';
import { changeSettings, settings } from '../../core/settings';
import { useStore } from '../../core/store';
import { alertsCapable } from '../../core/chat';
import { useHere } from '../../shell/Here';
import { Button } from '../../ui/Button';
import { Card, ToggleRow } from '../../ui/Card';
import { SectionHead } from '../../ui/Head';
import { Note, PageScroll } from '../../ui/PageScroll';

const KINDS: { key: keyof AlertPrefs; title: string }[] = [
  { key: 'requests', title: 'An agent needs you' },
  { key: 'finished', title: 'An agent finished' },
  { key: 'bots', title: 'A bot needs your OK' },
  { key: 'plans', title: 'A plan is almost out' },
];
const TALL = 68;

export function Alerts() {
  const { device, link } = useHere();
  const { alerts, lockScreen } = useStore(settings);
  const { known, token } = useStore(push);
  const [refused, setRefused] = useState(false);
  const old = link.version !== null && !alertsCapable(link.version);
  const off = known && !token;
  const kinds = old ? KINDS.slice(0, 2) : KINDS;
  const turnOn = () => {
    if (refused) {
      Linking.openSettings().catch(() => undefined);
      return;
    }
    syncPush(true).finally(() => setRefused(push.get().token === null));
  };
  return (
    <PageScroll title="Alerts">
      {off ? (
        <>
          <Note text={refused ? 'This phone is not letting Octo send alerts. You can change that in the settings of the phone.' : 'This phone gets no alerts from Octo yet.'} />
          <Button kind="primary" text={refused ? 'Open the settings' : 'Turn on alerts'} onPress={turnOn} />
        </>
      ) : null}
      <Card>
        {kinds.map(({ key, title }) => (
          <ToggleRow key={key} title={title} on={alerts[key]} flip={on => changeSettings({ alerts: { ...alerts, [key]: on } })} />
        ))}
      </Card>
      {old ? <Note text={`Update Octo on ${device.name} so these also count when this app is closed.`} /> : null}
      {activities.supported() ? (
        <>
          <SectionHead inset title="Lock Screen" />
          <Card>
            <ToggleRow title="Show working agents" text="Without opening the app" tall={TALL} on={lockScreen} flip={on => changeSettings({ lockScreen: on })} />
          </Card>
        </>
      ) : null}
    </PageScroll>
  );
}
