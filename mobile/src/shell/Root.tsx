import { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { agentLine } from '../core/agents';
import { devices, findDevice } from '../core/devices';
import { buzz } from '../core/haptics';
import type { Attention } from '../core/links';
import { nav, openDevice, watching } from '../core/nav';
import { boot, links } from '../core/runtime';
import { settings } from '../core/settings';
import { useSelect } from '../core/store';
import { Blocked } from '../screens/start/Blocked';
import { Welcome } from '../screens/start/Welcome';
import { ThemeProvider, useReduced, useTheme } from '../theme/ThemeContext';
import { ActiveContext } from '../ui/active';
import { SheetHost, sheets } from '../ui/Sheet';
import { toast, ToastHost } from '../ui/Toast';
import { BottomContext } from './bar';
import { Here } from './Here';
import { openPage } from './open';
import { Pages } from './Pages';
import { TabStage } from './TabStage';

const BEHIND_SCALE = 0.94;
const BEHIND_RADIUS = 30;

function notice({ device, agent, kind }: Attention): void {
  const { requests, finished } = settings.get().alerts;
  if (kind === 'needs' ? !requests : !finished) return;
  const seen = watching.get();
  if (seen && seen.device === device && (seen.agent === agent.id || (kind === 'needs' && seen.agent === null))) return;
  const where = seen && seen.device === device ? '' : findDevice(device)?.name || '';
  const open = () => openDevice(device, agent.id);
  const line = agentLine(kind);
  if (kind === 'needs') toast(where ? `${line} on ${where}` : line, 'warn', { title: agent.name, action: { label: 'Open', run: open } });
  else toast(where ? `${line} on ${where}` : line, 'success', { title: agent.name, action: { label: 'See', run: open } });
  buzz(kind);
}

function Shell() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReduced();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const paired = useSelect(devices, list => list.length > 0);
  const sheet = useSelect(sheets, spec => spec !== null);
  const depth = useSharedValue(0);

  useEffect(() => {
    let mounted = true;
    const done = () => {
      if (mounted) setReady(true);
    };
    boot().then(done, done);
    const stop = links.notice(notice);
    return () => {
      mounted = false;
      stop();
    };
  }, []);

  useEffect(() => {
    if (ready && !paired) nav.update(state => ({ ...state, tab: 'agents' }));
  }, [ready, paired]);

  const behind = useAnimatedStyle(() => ({
    borderRadius: reduced ? 0 : interpolate(depth.value, [0, 1], [0, BEHIND_RADIUS], 'clamp'),
    transform: [{ scale: reduced ? 1 : interpolate(depth.value, [0, 1], [1, BEHIND_SCALE], 'clamp') }],
  }));
  const pages = <Pages render={openPage} onBusy={setBusy} />;
  return (
    <BottomContext.Provider value={insets.bottom}>
      <View style={styles.root}>
        <StatusBar barStyle={t.light && !sheet ? 'dark-content' : 'light-content'} />
        <Animated.View style={[styles.stage, { backgroundColor: t.bg }, behind]}>
          <ActiveContext.Provider value={!sheet}>
            {!ready ? null : paired ? (
              <Here>
                <View style={styles.fill} accessibilityElementsHidden={busy} importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}>
                  <ActiveContext.Provider value={!busy && !sheet}>
                    <TabStage />
                    <Blocked />
                  </ActiveContext.Provider>
                </View>
                {pages}
              </Here>
            ) : (
              <>
                <Welcome />
                {pages}
              </>
            )}
          </ActiveContext.Provider>
        </Animated.View>
        <SheetHost depth={depth} />
        <ToastHost />
      </View>
    </BottomContext.Provider>
  );
}

export function Root() {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <ThemeProvider>
            <Shell />
          </ThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  root: { flex: 1, backgroundColor: '#000000' },
  stage: { flex: 1, overflow: 'hidden' },
});
