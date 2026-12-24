import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { title } from '../../core/agents';
import type { Attachment } from '../../core/attach';
import { attachCapable, chipNote, fileLabel, progress, uploading } from '../../core/attach';
import { home, pop } from '../../core/nav';
import { buzz } from '../../core/haptics';
import { useSelect, useStore } from '../../core/store';
import { draft, folderName } from '../../core/task';
import { useHere } from '../../shell/Here';
import { openAttach } from '../../sheets/Attach';
import { openMore } from '../../sheets/More';
import { openWhere } from '../../sheets/Where';
import { openWho } from '../../sheets/Who';
import { kindColor } from '../../theme/kinds';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans, tracking } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Chip } from '../../ui/Chip';
import { PageHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { useLiftStyle } from '../../ui/lift';
import { Press } from '../../ui/Press';
import { ProviderMark } from '../../ui/ProviderMark';
import { Round } from '../../ui/Round';

const REST = 14;
const MARK = 18;
const PICTURE = /\.(png|jpe?g|gif|webp|heic|heif)$/i;
const ASK = 'What do you want done?';
const TERMINAL_ASK = 'Which command? Leave it empty for a clean terminal.';

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    scroll: { flex: 1 },
    body: { gap: 16, paddingVertical: 12, paddingHorizontal: 24 },
    input: { ...sans(26, 500, 34), ...tracking(26, -0.01), color: t.text, padding: 0, textAlignVertical: 'top' },
    file: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10, maxWidth: '100%', borderRadius: 18, paddingVertical: 8, paddingLeft: 8, paddingRight: 4, backgroundColor: t.surface, overflow: 'hidden' },
    tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceRaised },
    words: { flexShrink: 1, minWidth: 0 },
    name: { ...sans(15, 500, 20), color: t.text },
    note: { ...sans(13, 400, 17), color: t.textMuted },
    lost: { color: t.lost },
    remove: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    bar: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: t.accent },
    choices: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingHorizontal: 16 },
    who: { flexShrink: 1 },
    where: { flexShrink: 3, minWidth: 64 },
    space: { flexGrow: 1 },
    mark: mono(15),
    on: { borderWidth: 1.5, borderColor: t.accent },
  });

function Added({ file, onRemove }: { file: Attachment; onRemove: () => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  const sending = file.phase === 'sending' || file.phase === 'sent';
  return (
    <Appear shrink style={s.file}>
      {PICTURE.test(file.name) ? (
        <Image source={{ uri: file.uri }} style={s.tile} />
      ) : (
        <View style={s.tile}>
          <Icon name="file" size={20} color={t.textMuted} />
        </View>
      )}
      <View style={s.words}>
        <Text style={s.name} numberOfLines={1}>
          {fileLabel(file.name)}
        </Text>
        {sending || file.phase === 'failed' ? <Text style={[s.note, file.phase === 'failed' && s.lost]}>{chipNote(file)}</Text> : null}
      </View>
      <Press style={s.remove} label={`remove ${file.name}`} onPress={onRemove}>
        <Icon name="close" size={16} color={t.textMuted} />
      </Press>
      {sending ? <View style={[s.bar, { width: `${Math.round(progress(file) * 100)}%` }]} /> : null}
    </Appear>
  );
}

export function Task({ text: initial }: { text?: string }) {
  const t = useTheme();
  const s = useStyles(styles);
  const scope = useHere();
  const { link, workspace, device } = scope;
  const [text, setText] = useState(initial || draft.get());
  const live = useSelect(link.store, state => state.phase === 'live');
  useSelect(link.store, state => state.overview);
  useSelect(workspace.store, state => state.where);
  const files = useStore(workspace.uploads.store);
  const lift = useLiftStyle(REST);
  const who = workspace.currentWho();
  const setup = workspace.currentProfile();
  const terminal = who === 'terminal';
  const attachable = !terminal && attachCapable(link.version);
  const added = attachable ? files : [];
  const sending = uploading(added);
  const where = workspace.currentWhere();
  const ready = live && (terminal || text.trim() !== '' || added.length > 0);

  const change = (next: string) => {
    setText(next);
    draft.set(next);
  };
  const leave = () => {
    workspace.uploads.clear();
    pop();
  };
  const launched = () => {
    draft.set('');
    buzz('done');
    home('agents');
  };
  const send = () => {
    if (sending) {
      workspace.uploads.cancel();
      return;
    }
    if (!added.length) {
      if (workspace.begin(text)) launched();
      return;
    }
    workspace.launch(text).then(
      done => {
        if (done) launched();
      },
      () => {},
    );
  };
  return (
    <View style={s.view}>
      <PageHead title="New task" line={live ? undefined : 'Reconnecting'} close onBack={leave} />
      <ScrollView style={s.scroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <TextInput
          style={s.input}
          value={text}
          onChangeText={change}
          autoFocus
          multiline
          scrollEnabled={false}
          placeholder={terminal ? TERMINAL_ASK : ASK}
          placeholderTextColor={t.textMuted}
          selectionColor={t.accent}
          cursorColor={t.accent}
          keyboardAppearance={t.light ? 'light' : 'dark'}
          autoCapitalize={terminal ? 'none' : 'sentences'}
          autoCorrect={!terminal}
          accessibilityLabel={ASK}
        />
        {added.map(file => (
          <Added key={file.key} file={file} onRemove={() => workspace.uploads.remove(file.key)} />
        ))}
      </ScrollView>
      <Animated.View style={[s.choices, lift]}>
        <View style={s.who}>
          <Chip lead={setup ? undefined : <ProviderMark kind={who} size={MARK} style={[s.mark, { color: kindColor(t, who) }]} />} icon={setup ? 'star' : undefined} text={setup ? setup.name : title(who)} label={`who does it, ${setup ? setup.name : title(who)}`} onPress={() => openWho(scope)} />
        </View>
        <View style={s.where}>
          <Chip icon="folder" text={folderName(where)} label={`in which folder, ${folderName(where)}`} onPress={() => openWhere({ scope, current: where, pick: path => workspace.setWhere(path) })} />
        </View>
        {terminal ? null : <Round icon="sliders" label="more options" style={device.prefs.worktree || device.prefs.bypass ? s.on : undefined} onPress={() => openMore(scope)} />}
        {attachable ? <Round icon="plus" label="add something" disabled={sending} onPress={() => openAttach(scope)} /> : null}
        <View style={s.space} />
        <Round icon={sending ? 'close' : 'send'} glyph={24} tone={ready || sending ? 'accent' : 'raised'} label={sending ? 'stop sending the files' : 'start'} disabled={!ready && !sending} onPress={send} />
      </Animated.View>
    </View>
  );
}
