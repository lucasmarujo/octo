import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Attachment } from '../../core/attach';
import { chipNote, fileLabel, progress } from '../../core/attach';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';

const styles = (t: Theme) =>
  StyleSheet.create({
    files: { flexGrow: 0 },
    content: { gap: 8, paddingHorizontal: 16 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 240, height: 52, paddingLeft: 16, borderRadius: 18, backgroundColor: t.surfaceRaised, overflow: 'hidden' },
    body: { flexShrink: 1, minWidth: 0 },
    name: { ...sans(15, 600, 20), color: t.text },
    note: { ...sans(13, 400, 17), color: t.textMuted },
    bar: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: t.accent },
    remove: { width: 44, height: 52, alignItems: 'center', justifyContent: 'center' },
  });

const File = React.memo(function File({ file, onRemove }: { file: Attachment; onRemove: (key: number) => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  const color = file.phase === 'failed' ? t.lost : file.phase === 'done' ? t.done : t.textMuted;
  const share = file.phase === 'sending' || file.phase === 'sent' ? progress(file) : 0;
  return (
    <Appear shrink style={s.chip}>
      <View style={s.body} accessible accessibilityLabel={`${file.name}, ${chipNote(file)}`}>
        <Text style={s.name} numberOfLines={1}>
          {fileLabel(file.name)}
        </Text>
        <Text style={[s.note, { color }]} numberOfLines={1}>
          {chipNote(file)}
        </Text>
      </View>
      <Press style={s.remove} label={`remove ${file.name}`} onPress={() => onRemove(file.key)}>
        <Icon name="close" size={16} color={t.textMuted} />
      </Press>
      {share ? <View style={[s.bar, { width: `${Math.round(share * 100)}%` }]} /> : null}
    </Appear>
  );
});

export function Files({ files, onRemove }: { files: Attachment[]; onRemove: (key: number) => void }) {
  const s = useStyles(styles);
  if (!files.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.files} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" accessibilityLabel="attached files">
      {files.map(file => (
        <File key={file.key} file={file} onRemove={onRemove} />
      ))}
    </ScrollView>
  );
}
