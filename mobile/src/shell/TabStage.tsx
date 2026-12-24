import { usePathname, useRouter } from 'expo-router';
import { Tabs as BarTabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect } from 'react';

import { goTab, nav, push } from '../core/nav';
import { needsCount } from '../core/octo';
import { useSelect } from '../core/store';
import { useTheme } from '../theme/ThemeContext';
import { SANS } from '../theme/type';
import { useHere } from './Here';
import { TabBar } from './TabBar';
import { NATIVE_BAR, NEW_LABEL, NEW_ROUTE, pathOf, tabAt, TABS } from './tabs';

function useTabSync(): void {
  const router = useRouter();
  const path = usePathname();
  const tab = useSelect(nav, state => state.tab);

  useEffect(() => {
    const shown = tabAt(path);
    if (shown) goTab(shown);
  }, [path]);

  useEffect(() => {
    if (tabAt(path) !== tab) router.navigate(pathOf(tab));
  }, [tab]);
}

export function TabStage() {
  const t = useTheme();
  const { workspace } = useHere();
  const needs = useSelect(workspace.octo.view, view => (view && view.enabled ? needsCount(view) : 0));
  useTabSync();

  if (!NATIVE_BAR) {
    return (
      <BarTabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }} tabBar={props => <TabBar {...props} waiting={needs > 0} />}>
        {TABS.map(item => (
          <BarTabs.Screen key={item.route} name={item.route} />
        ))}
        <BarTabs.Screen name={NEW_ROUTE} />
      </BarTabs>
    );
  }
  return (
    <NativeTabs
      tintColor={t.accent}
      iconColor={{ default: t.textMuted, selected: t.accent }}
      labelStyle={{ default: { fontFamily: SANS, fontWeight: '600', color: t.textMuted }, selected: { fontFamily: SANS, fontWeight: '600', color: t.text } }}
      badgeBackgroundColor={t.waiting}>
      {TABS.map(item => (
        <NativeTabs.Trigger key={item.route} name={item.route} disableAutomaticContentInsets contentStyle={{ backgroundColor: t.bg }}>
          <NativeTabs.Trigger.Icon src={item.image} renderingMode="template" />
          <NativeTabs.Trigger.Label>{item.title}</NativeTabs.Trigger.Label>
          {item.tab === 'octo' && needs ? <NativeTabs.Trigger.Badge>{String(needs)}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
      ))}
      <NativeTabs.Trigger name={NEW_ROUTE} role="search" disabled accessibilityLabel={NEW_LABEL} listeners={{ tabPress: () => push({ name: 'task' }) }}>
        <NativeTabs.Trigger.Icon sf="plus" />
        <NativeTabs.Trigger.Label hidden />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
