import type { ImageSourcePropType } from 'react-native';
import { Platform } from 'react-native';

import type { Tab } from '../core/nav';
import type { IconName } from '../ui/Icon';

export type TabItem = {
  tab: Tab;
  route: 'index' | 'octo' | 'bots' | 'you';
  path: '/' | '/octo' | '/bots' | '/you';
  title: string;
  icon: IconName;
  image: ImageSourcePropType;
};

const LIQUID_GLASS_IOS = 26;
export const NEW_ROUTE = 'new';
export const NEW_LABEL = 'New task';

export const TABS: TabItem[] = [
  { tab: 'agents', route: 'index', path: '/', title: 'Agents', icon: 'menu', image: require('../../assets/tabs/agents.png') },
  { tab: 'octo', route: 'octo', path: '/octo', title: 'Octo', icon: 'octo', image: require('../../assets/tabs/octo.png') },
  { tab: 'bots', route: 'bots', path: '/bots', title: 'Bots', icon: 'bot', image: require('../../assets/tabs/bots.png') },
  { tab: 'you', route: 'you', path: '/you', title: 'You', icon: 'person', image: require('../../assets/tabs/you.png') },
];

export function nativeBar(os: string, version: string | number): boolean {
  return os === 'ios' && Number.parseInt(String(version), 10) >= LIQUID_GLASS_IOS;
}

export function tabAt(path: string): Tab | null {
  return TABS.find(item => item.path === path)?.tab || null;
}

export function pathOf(tab: Tab): TabItem['path'] {
  return (TABS.find(item => item.tab === tab) || TABS[0]).path;
}

export const NATIVE_BAR = nativeBar(Platform.OS, Platform.Version);
