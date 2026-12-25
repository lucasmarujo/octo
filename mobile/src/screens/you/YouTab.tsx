import { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { title } from '../../core/agents';
import { needsLogin, workingCount } from '../../core/connectors';
import { devices } from '../../core/devices';
import { plansOf } from '../../core/home';
import type { Page } from '../../core/nav';
import { push } from '../../core/nav';
import type { AgentKind } from '../../core/protocol';
import { push as pushState } from '../../core/push';
import { settings } from '../../core/settings';
import { money } from '../../core/spend';
import { useSelect } from '../../core/store';
import { useBarSpace } from '../../shell/bar';
import { useHere } from '../../shell/Here';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { THEME_NAMES } from '../../theme/tokens';
import { Card, Row } from '../../ui/Card';
import { BigHead } from '../../ui/Head';
import type { IconName } from '../../ui/Icon';
import { Shade } from '../../ui/Shade';

const TALL = 68;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    body: { gap: 12, paddingHorizontal: 16 },
  });

type Item = {
  page: Page;
  icon: IconName;
  title: string;
  text?: string | null;
  textColor?: string;
  value?: string;
};

export function YouTab() {
  const t = useTheme();
  const s = useStyles(styles);
  const space = useBarSpace();
  const { link, spend, connectors } = useHere();
  const usage = useSelect(link.store, state => state.usage);
  const phase = useSelect(link.store, state => state.phase);
  const month = useSelect(spend.store, state => state.month);
  const connections = useSelect(connectors.store, state => state.connections);
  const count = useSelect(devices, list => list.length);
  const token = useSelect(pushState, state => state.token);
  const theme = useSelect(settings, state => state.theme);
  const plans = plansOf(usage);
  const first = plans.find(plan => plan.low) || plans[0];
  const waiting = needsLogin(connections);
  const live = phase === 'live';
  const open = useCallback((page: Page) => () => push(page), []);

  const plan: Item = { page: { name: 'limits' }, icon: 'gauge', title: 'Plan limits', text: first ? `${title(first.kind as AgentKind)} has ${first.text} left` : 'No plan with limits', textColor: first?.low ? t.lost : undefined };
  const spending: Item[] = !live || spend.capable() ? [{ page: { name: 'spending' }, icon: 'money', title: 'Spending', text: month === null ? 'What your agents used' : `${money(month)} in 30 days` }] : [];
  const apps: Item[] =
    !live || connectors.capable()
      ? [
          {
            page: { name: 'apps' },
            icon: 'plug',
            title: 'Connected apps',
            text: waiting.length === 1 ? `${waiting[0].name} needs login` : waiting.length ? `${waiting.length} need login` : connections ? `${workingCount(connections)} on` : 'What your bots can use',
            textColor: waiting.length ? t.waiting : undefined,
          },
        ]
      : [];
  const phone: Item[] = [
    { page: { name: 'computers' }, icon: 'computer', title: 'Computers', value: String(count) },
    { page: { name: 'alerts' }, icon: 'bell', title: 'Alerts', value: token ? 'On' : 'Off' },
    { page: { name: 'look' }, icon: 'sun', title: 'Look and feel', value: THEME_NAMES[theme] },
  ];
  const row = (item: Item) => <Row key={item.title} icon={item.icon} title={item.title} text={item.text} textColor={item.textColor} value={item.value} tall={item.text ? TALL : undefined} more onPress={open(item.page)} />;
  return (
    <View style={s.view}>
      <ScrollView contentContainerStyle={{ paddingBottom: space }} showsVerticalScrollIndicator={false}>
        <BigHead title="You" tight />
        <View style={s.body}>
          <Card>{[plan, ...spending, ...apps].map(row)}</Card>
          <Card>{phone.map(row)}</Card>
        </View>
      </ScrollView>
      <Shade />
    </View>
  );
}
