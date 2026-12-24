import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { buzz } from '../../core/haptics';
import { pop } from '../../core/nav';
import { canSaveInstructions, instructionsTooLong } from '../../core/octo';
import { useStore } from '../../core/store';
import { folderName } from '../../core/task';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Bones } from '../../ui/Bones';
import { PageHead } from '../../ui/Head';
import { toast } from '../../ui/Toast';

const TOO_LONG = 'This is too long. Make it shorter to save.';
const NOT_SENT = "Can't reach the computer. Nothing was saved yet.";
const END = 40;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    body: { gap: 14, paddingVertical: 12, paddingHorizontal: 24, paddingBottom: END },
    input: { ...sans(20, 400, 30), color: t.text, padding: 0, textAlignVertical: 'top', minHeight: 200 },
    error: { ...sans(15, 400, 20), color: t.lost },
  });

export function Rules({ project }: { project: string | null }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { octo } = useHere().workspace;
  const state = useStore(octo.file);
  const file = state && state.project === project ? state.file : null;
  const saved = file ? file.text : null;
  const [text, setText] = useState('');
  const leaving = useRef(false);

  useEffect(() => {
    octo.readInstructions(project);
    return () => octo.closeInstructions();
  }, [octo, project]);
  useEffect(() => {
    if (saved === null) return;
    if (leaving.current) {
      pop();
      return;
    }
    setText(saved);
  }, [saved]);

  const saving = Boolean(state && state.saving);
  useEffect(() => {
    if (leaving.current && !saving && file) pop();
  }, [saving, file]);

  const ready = canSaveInstructions(saved, text) && !saving;
  const save = () => {
    if (!octo.saveInstructions(project, text)) {
      toast(NOT_SENT, 'warn');
      return;
    }
    buzz('done');
    leaving.current = true;
  };
  const back = () => {
    if (saved === null || text === saved) pop();
    else openConfirm({ title: 'Leave without saving?', text: 'What you changed here goes away.', action: 'Leave' }, () => pop(), { stay: 'Keep writing' });
  };
  return (
    <View style={s.view}>
      <PageHead title="Your rules" line={project ? `Only for ${folderName(project)}` : 'For all projects'} close onBack={back} action={{ icon: 'check', label: 'Save', tone: 'accent', disabled: !ready, run: save }} />
      {file ? (
        <KeyboardAwareScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" bottomOffset={END}>
          {instructionsTooLong(text) ? <Text style={s.error}>{TOO_LONG}</Text> : null}
          <TextInput style={s.input} value={text} onChangeText={setText} multiline scrollEnabled={false} autoFocus={!saved} placeholder={'Always run the tests before saying it is done.\nNever push to main without asking me.'} placeholderTextColor={t.textFaint} selectionColor={t.accent} cursorColor={t.accent} keyboardAppearance={t.light ? 'light' : 'dark'} accessibilityLabel="Your rules" />
        </KeyboardAwareScrollView>
      ) : (
        <Bones />
      )}
    </View>
  );
}
