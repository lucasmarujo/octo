import { AppState } from 'react-native';

import OctoActivity from '../../modules/octo-activity';
import Link from '../../modules/octo-link';
import OctoWatch from '../../modules/octo-watch';
import { LiveActivities, watchActivities } from './activity';
import { loadDevices } from './devices';
import { loadIdentity } from './identity';
import { Links } from './links';
import { startNotifications } from './notifications';
import { watchCalm } from './calm';
import { loadLeft } from './home';
import { loadSettings } from './settings';
import { WatchBridge, confirmLink, keepWatch, loadWatch, openFromWatch, watchWearables } from './watch';

export const links = new Links(Link);
export const activities = new LiveActivities(OctoActivity, (device, agent) => links.of(device)?.send({ type: 'unfollow', agent }));
export const watch = new WatchBridge(OctoWatch, links, confirmLink, openFromWatch, keepWatch);

export async function boot(): Promise<void> {
  const [identity] = await Promise.all([loadIdentity(), loadSettings(), loadDevices(), loadLeft(), loadWatch(watch)]);
  Link.addListener('onReady', event => links.onReady(event.id));
  Link.addListener('onMessage', event => links.onMessage(event.id, event.text));
  Link.addListener('onClosed', event => links.onClosed(event.id, event.code));
  AppState.addEventListener('change', state => {
    if (state === 'active') links.foreground(Date.now());
    else if (state === 'background') links.background(Date.now());
  });
  watchCalm();
  links.start(identity);
  startNotifications(links);
  watchActivities(links, activities);
  watchWearables(links, watch, OctoWatch, Date.now);
}
