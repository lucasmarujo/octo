import type { Device } from '../core/devices';
import { forgetDevice } from '../core/devices';
import { connectionLine } from '../core/home';
import { openPairing } from '../core/nav';
import { links } from '../core/runtime';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';

export function askForget(device: Device): void {
  openConfirm({ title: `Remove ${device.name}?`, text: 'Its agents keep working there. To come back, scan its code again.', action: 'Remove from this phone' }, () => forgetDevice(device.id));
}

export function openComputer(device: Device): void {
  const phase = links.of(device.id)?.store.get().phase || 'offline';
  openSheet({
    title: device.name,
    text: connectionLine(phase, device.seenAt, Date.now()).text,
    content: (
      <Menu>
        <Item
          icon="scan"
          strong
          text="Connect again"
          detail="Scan the code it shows now"
          onPress={() => {
            closeSheet();
            openPairing(device.id);
          }}
        />
        <Item icon="trash" strong danger text="Remove from this phone" detail="Its agents keep working there" onPress={() => askForget(device)} />
      </Menu>
    ),
  });
}
