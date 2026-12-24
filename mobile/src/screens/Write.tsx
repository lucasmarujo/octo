import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { buzz } from '../core/haptics';
import type { WriteSpec } from '../core/nav';
import { nav, pop } from '../core/nav';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans, tracking } from '../theme/type';
import { ToggleRow } from '../ui/Card';
import { PageHead } from '../ui/Head';

const END = 40;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    body: { gap: 10, paddingVertical: 12, paddingHorizontal: 24, paddingBottom: END },
    input: { ...sans(26, 500, 34), ...tracking(26, -0.01), color: t.text, padding: 0, paddingTop: 0, textAlignVertical: 'top' },
    long: { ...sans(20, 400, 29), letterSpacing: 0 },
    hint: { ...sans(16, 400, 22), color: t.textMuted },
    error: { color: t.lost },
  });

export function Write({ spec }: { spec: WriteSpec }) {
  const t = useTheme();
  const s = useStyles(styles);
  const [text, setText] = useState(spec.initial || '');
  const [on, setOn] = useState(spec.toggle?.on || false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);
  const ready = Boolean(spec.empty || text.trim());
  const finish = () => {
    if (!ready || sent.current) return;
    const page = nav.get().pages.at(-1);
    const problem = spec.done(text.trim(), on);
    if (problem) {
      setError(problem);
      buzz('error');
      return;
    }
    sent.current = true;
    if (nav.get().pages.at(-1) === page) pop();
  };
  return (
    <View style={s.view}>
      <PageHead title={spec.title} line={spec.line} close onBack={pop} action={{ icon: 'check', label: 'Save', tone: 'accent', disabled: !ready, run: finish }} />
      <KeyboardAwareScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" bottomOffset={END}>
        {spec.about ? <Text style={s.hint}>{spec.about}</Text> : null}
        <TextInput
          style={[s.input, spec.long && s.long]}
          value={text}
          onChangeText={next => {
            setText(next);
            setError(null);
          }}
          autoFocus
          multiline={spec.long}
          scrollEnabled={!spec.long}
          maxLength={spec.max}
          placeholder={spec.placeholder}
          placeholderTextColor={t.textFaint}
          selectionColor={t.accent}
          cursorColor={t.accent}
          keyboardType={spec.keyboard}
          keyboardAppearance={t.light ? 'light' : 'dark'}
          returnKeyType={spec.long ? 'default' : 'done'}
          onSubmitEditing={spec.long ? undefined : finish}
          accessibilityLabel={spec.title}
          accessibilityHint={spec.hint}
        />
        {error || spec.hint ? (
          <Text style={[s.hint, error ? s.error : null]} accessibilityLiveRegion={error ? 'polite' : 'none'}>
            {error || spec.hint}
          </Text>
        ) : null}
        {spec.toggle ? <ToggleRow last title={spec.toggle.text} on={on} flip={setOn} /> : null}
      </KeyboardAwareScrollView>
    </View>
  );
}
