import type { Device } from '../../core/devices';
import { devices } from '../../core/devices';
import { connectionLine } from '../../core/home';
import type { DeviceLink } from '../../core/link';
import { openPairing } from '../../core/nav';
import { links } from '../../core/runtime';
import { useSelect, useStore } from '../../core/store';
import { openComputer } from '../../sheets/Computer';
import { useTheme } from '../../theme/ThemeContext';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { PageScroll } from '../../ui/PageScroll';

const TALL = 68;

function ComputerRow({ device, link, last }: { device: Device; link: DeviceLink; last?: boolean }) {
  const t = useTheme();
  const phase = useSelect(link.store, state => state.phase);
  const line = connectionLine(phase, device.seenAt, Date.now());
  return <Row icon="computer" title={device.name} text={line.text} textColor={line.on ? t.done : undefined} tall={TALL} more last={last} onPress={() => openComputer(device)} />;
}

export function Computers() {
  const list = useStore(devices);
  const all = useStore(links.store);
  return (
    <PageScroll title="Computers">
      <Card>
        {list.map(device => {
          const link = all.get(device.id);
          return link ? <ComputerRow key={device.id} device={device} link={link} /> : null;
        })}
      </Card>
      <Button text="Add a computer" style={{ marginTop: 6 }} onPress={() => openPairing()} />
    </PageScroll>
  );
}
