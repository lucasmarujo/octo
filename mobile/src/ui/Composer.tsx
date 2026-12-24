import React, { useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Glass } from './Glass';
import { Round } from './Round';

export type ComposerHandle = {
  fill(text: string): void;
};

type Props = {
  placeholder: string;
  onSend: (text: string) => boolean | Promise<boolean>;
  onAdd?: () => void;
  onStop?: () => void;
  stopLabel?: string;
  sendable?: boolean;
  disabled?: boolean;
  outlined?: boolean;
  plain?: boolean;
  onText?: (text: string) => void;
};

const MAX_HEIGHT = 140;
const BUTTON = 40;
const GLYPH = 20;

const styles = (t: Theme) =>
  StyleSheet.create({
    box: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, minHeight: 56, borderRadius: 28, padding: 8 },
    outlined: { borderWidth: 1.5, borderColor: t.borderStrong, padding: 6.5 },
    indent: { paddingLeft: 20 },
    input: { ...sans(17, 400, 22), color: t.text, flex: 1, minHeight: BUTTON, maxHeight: MAX_HEIGHT, paddingTop: 9, paddingBottom: 9, paddingHorizontal: 0, textAlignVertical: 'center' },
  });

export const Composer = React.forwardRef<ComposerHandle, Props>(function Composer({ placeholder, onSend, onAdd, onStop, stopLabel = 'stop what it is doing', sendable = false, disabled = false, outlined = false, plain = false, onText }, ref) {
  const t = useTheme();
  const s = useStyles(styles);
  const [text, setText] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const change = (next: string) => {
    setText(next);
    onText?.(next);
  };
  useImperativeHandle(ref, () => ({
    fill(value: string) {
      change(value);
      input.current?.focus();
    },
  }));
  const ready = !disabled && (sendable || text.trim() !== '');
  const send = () => {
    if (!ready) return;
    const typed = text;
    const clear = (sent: boolean) => {
      if (sent) setText(current => (current === typed ? '' : current));
      if (sent) onText?.('');
    };
    const sent = onSend(typed);
    if (typeof sent === 'boolean') clear(sent);
    else sent.then(clear, () => {});
  };
  const stopping = Boolean(onStop) && !ready;
  const body = (
    <>
      {onAdd ? <Round icon="plus" tone="bare" size={BUTTON} label="add something" onPress={onAdd} /> : null}
      <TextInput
        ref={input}
        style={s.input}
        value={text}
        onChangeText={change}
        onSubmitEditing={send}
        submitBehavior="submit"
        returnKeyType="send"
        multiline
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor={t.textMuted}
        selectionColor={t.accent}
        cursorColor={t.accent}
        keyboardAppearance={t.light ? 'light' : 'dark'}
        autoCapitalize={plain ? 'none' : 'sentences'}
        autoCorrect={!plain}
        spellCheck={!plain}
        accessibilityLabel={placeholder}
      />
      {stopping ? <Round icon="square" tone="text" size={BUTTON} glyph={GLYPH} label={stopLabel} onPress={onStop!} /> : <Round icon="send" tone={ready ? 'accent' : 'raised'} size={BUTTON} glyph={GLYPH} label="send" disabled={!ready} onPress={send} />}
    </>
  );
  if (outlined) return <View style={[s.box, s.outlined, !onAdd && s.indent]}>{body}</View>;
  return (
    <Glass solid={t.surface} style={[s.box, !onAdd && s.indent]}>
      {body}
    </Glass>
  );
});
