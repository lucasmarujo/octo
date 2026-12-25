import Scanner from '../../../modules/octo-scanner';
import { pairDevice, repairDevice } from '../../core/devices';
import { chooseDevice, nav, openPairing, push } from '../../core/nav';
import { parsePairingLink } from '../../core/pairing';
import { hideToast, toast } from '../../ui/Toast';

export const LOCAL_PAIRING = __DEV__ || process.env.EXPO_PUBLIC_LOCAL_PAIRING === '1';
const NOT_A_LINK = 'Copy the whole link, with the part after #k=.';

export function pairWith(text: string, replace?: string): boolean {
  const pairing = parsePairingLink(text, LOCAL_PAIRING);
  if (!pairing) return false;
  hideToast();
  const { device } = replace ? repairDevice(replace, pairing) : pairDevice(pairing);
  chooseDevice(device.id);
  nav.set({ tab: 'agents', pages: [] });
  push({ name: 'connected', device: device.id });
  return true;
}

export function pasteLink(replace?: string): void {
  push({
    name: 'write',
    spec: {
      title: 'Paste the link',
      placeholder: 'Link from Octo',
      hint: 'It is under the code, in Octo on your computer.',
      keyboard: 'url',
      done: text => (pairWith(text, replace) ? undefined : NOT_A_LINK),
    },
  });
}

export function scanCode(replace?: string): void {
  const off = () => toast('Turn it on in the settings of the phone, or paste the link.', 'warn', { title: 'The camera is off for Octo' });
  Scanner.requestAccess().then(granted => (granted ? openPairing(replace) : off()), off);
}
