import { StyleSheet, Text, View } from 'react-native';

import { ACCENT_DEFAULT } from '../../core/accent';
import { buzz } from '../../core/haptics';
import type { ThemeName } from '../../core/model';
import type { AgentView } from '../../core/settings';
import { changeSettings, settings } from '../../core/settings';
import { useStore } from '../../core/store';
import { openColor } from '../../sheets/Color';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { FIXED, THEME_NAMES, THEMES } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Card, Row, ToggleRow } from '../../ui/Card';
import { Choices } from '../../ui/Choices';
import { SectionHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { Note, PageScroll } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';

const SHOWN: ThemeName[] = ['gray', 'octo', 'light', 'old'];
const VIEWS: { value: AgentView; text: string }[] = [
  { value: 'chat', text: 'Chat' },
  { value: 'terminal', text: 'Terminal' },
];
const TALL = 68;
const GLYPH = 22;
const COLORS = [
  { hex: ACCENT_DEFAULT, name: 'Aqua' },
  { hex: '#78afff', name: 'Blue' },
  { hex: '#ba8cff', name: 'Purple' },
  { hex: '#ec80dc', name: 'Pink' },
  { hex: '#ff8a5c', name: 'Orange' },
  { hex: '#f0d65a', name: 'Yellow' },
];

const styles = (t: Theme) =>
  StyleSheet.create({
    themes: { flexDirection: 'row', gap: 10 },
    theme: { flex: 1, alignItems: 'center', gap: 8 },
    art: { width: '100%', height: 104, borderRadius: 18, borderWidth: 2.5, borderColor: t.border, paddingVertical: 12, paddingHorizontal: 10, gap: 6 },
    artOn: { borderColor: t.accent },
    line: { width: '60%', height: 8, borderRadius: 4 },
    block: { width: '100%', height: 18, borderRadius: 7 },
    name: { ...sans(15, 400, 20), color: t.textMuted },
    nameOn: { ...sans(15, 600, 20), color: t.text },
    colors: { flexDirection: 'row', justifyContent: 'space-between', padding: 4 },
    color: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
    off: { opacity: 0.35 },
    dot: { width: 22, height: 22, borderRadius: 11 },
  });

function Preview({ name, on }: { name: ThemeName; on: boolean }) {
  const s = useStyles(styles);
  const look = THEMES[name];
  return (
    <Press style={s.theme} role="radio" selected={on} label={THEME_NAMES[name]} feel="pick" onPress={() => changeSettings({ theme: name })}>
      <View style={[s.art, { backgroundColor: look.bg }, on && s.artOn]}>
        <View style={[s.line, { backgroundColor: look.text }]} />
        <View style={[s.block, { backgroundColor: look.surfaceRaised }]} />
        <View style={[s.block, { backgroundColor: look.surfaceRaised }]} />
      </View>
      <Text style={on ? s.nameOn : s.name}>{THEME_NAMES[name]}</Text>
    </Press>
  );
}

export function Look() {
  const t = useTheme();
  const s = useStyles(styles);
  const state = useStore(settings);
  const locked = t.name === FIXED;
  const chosen = state.accent || ACCENT_DEFAULT;
  const own = !COLORS.some(color => color.hex === chosen);
  return (
    <PageScroll title="Look and feel">
      <View style={s.themes} accessibilityRole="radiogroup">
        {SHOWN.map(name => (
          <Preview key={name} name={name} on={state.theme === name} />
        ))}
      </View>
      <Card>
        <ToggleRow title="Follow the phone" text="Light by day, dark by night" tall={TALL} on={state.theme === 'system'} flip={on => changeSettings({ theme: on ? 'system' : t.name })} />
      </Card>
      <SectionHead inset title="Color" />
      <View style={[s.colors, locked && s.off]} pointerEvents={locked ? 'none' : 'auto'} accessibilityRole="radiogroup">
        {COLORS.map(({ hex, name }) => (
          <Press key={hex} style={[s.color, { backgroundColor: hex }]} role="radio" selected={!locked && chosen === hex} label={name} feel="pick" disabled={locked} onPress={() => changeSettings({ accent: hex === ACCENT_DEFAULT ? null : hex })}>
            {!locked && chosen === hex ? <Icon name="check" size={GLYPH} color={t.accentInk} /> : null}
          </Press>
        ))}
      </View>
      {locked ? (
        <Note text="Classic keeps its own color." />
      ) : (
        <Card>
          <Row title="Your own color" trail={own ? <View style={[s.dot, { backgroundColor: chosen }]} /> : undefined} tick={own} more={!own} onPress={openColor} />
        </Card>
      )}
      <SectionHead inset title="Open agents as" />
      <Choices items={VIEWS} value={state.opens} label="Open agents as" onPick={opens => changeSettings({ opens })} />
      <Card>
        <ToggleRow
          title="Vibrate on touch"
          on={state.haptics}
          flip={on => {
            changeSettings({ haptics: on });
            buzz('tap');
          }}
        />
        <ToggleRow title="Less movement" on={state.reduced} flip={on => changeSettings({ reduced: on })} />
      </Card>
    </PageScroll>
  );
}
