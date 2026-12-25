import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiffFile, DiffLine } from '../../core/model';
import model from '../../core/model';
import { pop } from '../../core/nav';
import { useSelect, useStore } from '../../core/store';
import { totalsLine } from '../../core/talk';
import { useHere } from '../../shell/Here';
import { mix } from '../../theme/color';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans } from '../../theme/type';
import { Appear } from '../../ui/Appear';
import { Bones } from '../../ui/Bones';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/Head';
import { Note, Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';
import { toast } from '../../ui/Toast';
import { askMerge } from './Cards';
import { Turn } from './Steps';

const DIFF_LINES = 4000;
const OPEN_FILES = 3;
const FIRST_FILES = 4;
const FOOT_END = 12;
const PATH_END = /[^\\/]+$/;

type Shown = {
  files: DiffFile[];
  cut: boolean;
};

export function budgeted(files: DiffFile[], budget: number): Shown {
  const shown: DiffFile[] = [];
  let left = budget;
  for (const file of files) {
    if (left <= 0) break;
    const hunks = [];
    for (const hunk of file.hunks) {
      if (left <= 0) break;
      const lines = hunk.lines.slice(0, left);
      left -= lines.length;
      hunks.push({ ...hunk, lines });
    }
    shown.push({ ...file, hunks });
  }
  return { files: shown, cut: left <= 0 };
}

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    list: { gap: 12, paddingVertical: 8, paddingHorizontal: 16 },
    file: { borderRadius: 22, backgroundColor: t.surface, overflow: 'hidden' },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16 },
    names: { flex: 1, minWidth: 0 },
    name: { ...sans(17, 600, 22), color: t.text },
    folder: { ...sans(13, 400, 17), color: t.textMuted },
    added: { ...sans(15, 500, 20), color: t.done },
    removed: { ...sans(15, 500, 20), color: t.lost },
    body: { backgroundColor: t.termBg, paddingTop: 10, paddingBottom: 12 },
    column: { flexDirection: 'column', minWidth: '100%' },
    split: { height: 1, backgroundColor: t.border, marginVertical: 8 },
    line: { flexDirection: 'row', gap: 12, paddingVertical: 2, paddingHorizontal: 16, minWidth: '100%' },
    add: { backgroundColor: mix(t.done, 13) },
    del: { backgroundColor: mix(t.lost, 13) },
    number: { ...mono(13, 400, 22), width: 32, color: t.textMuted, textAlign: 'right' },
    text: { ...mono(13, 400, 22), color: t.termFg },
    addText: { color: mix(t.done, 60, t.termFg) },
    delText: { color: mix(t.lost, 60, t.termFg) },
    foot: { paddingTop: 12, paddingHorizontal: 20 },
  });

function Line({ line }: { line: DiffLine }) {
  const s = useStyles(styles);
  const mark = line.kind === 'ctx' ? String(line.number ?? '') : line.kind === 'add' ? '+' : '−';
  return (
    <View style={[s.line, line.kind === 'add' && s.add, line.kind === 'del' && s.del]}>
      <Text style={s.number}>{mark}</Text>
      <Text style={[s.text, line.kind === 'add' && s.addText, line.kind === 'del' && s.delText]}>{line.text || ' '}</Text>
    </View>
  );
}

const File = React.memo(function File({ file, start }: { file: DiffFile; start: boolean }) {
  const s = useStyles(styles);
  const [open, setOpen] = useState(start);
  const name = file.name.match(PATH_END)?.[0] || file.name;
  const folder = file.name.slice(0, file.name.length - name.length).replace(/[\\/]$/, '');
  return (
    <View style={s.file}>
      <Press soft style={s.head} expanded={open} label={`${file.name}, ${file.insertions} in, ${file.deletions} out`} onPress={() => setOpen(!open)}>
        <View style={s.names}>
          <Text style={s.name} numberOfLines={1}>
            {name}
          </Text>
          {folder ? (
            <Text style={s.folder} numberOfLines={1} ellipsizeMode="head">
              {folder}
            </Text>
          ) : null}
        </View>
        {file.insertions ? <Text style={s.added}>{`+${file.insertions}`}</Text> : null}
        {file.deletions ? <Text style={s.removed}>{`−${file.deletions}`}</Text> : null}
        <Turn open={open} size={18} />
      </Press>
      {open && file.hunks.length ? (
        <Appear style={s.body}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.column}>
            {file.hunks.map((hunk, index) => (
              <View key={index}>
                {index ? <View style={s.split} /> : null}
                {hunk.lines.map((line, at) => (
                  <Line key={at} line={line} />
                ))}
              </View>
            ))}
          </ScrollView>
        </Appear>
      ) : null}
    </View>
  );
});

export function Changes({ id }: { id: number }) {
  const s = useStyles(styles);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scope = useHere();
  const { link, workspace, diffs } = scope;
  const agent = useSelect(link.store, state => state.overview?.agents.find(item => item.id === id) || null);
  const live = useSelect(link.store, state => state.phase === 'live');
  const message = useStore(diffs);

  useEffect(() => {
    diffs.set(null);
  }, [diffs, id]);
  useEffect(() => {
    if (live) workspace.send({ type: 'diff', agent: id });
  }, [workspace, id, live]);

  const mine = message && message.agent === id ? message : null;
  const files = useMemo(() => (mine ? model.diffFiles(mine.text) : []), [mine]);
  const totals = useMemo(() => model.diffTotals(files), [files]);
  const shown = useMemo(() => budgeted(files, DIFF_LINES), [files]);
  const render = useCallback(({ item, index }: { item: DiffFile; index: number }) => <File file={item} start={index < OPEN_FILES} />, []);
  const copy = () => {
    if (!mine) return;
    Clipboard.setStringAsync(mine.text).then(
      () => toast('Copied', 'success'),
      () => toast('Could not copy the changes', 'error'),
    );
  };
  const body = () => {
    if (!mine) return <Bones count={4} />;
    if (!files.length) return <Trouble text="No changes yet." />;
    return (
      <FlatList
        data={shown.files}
        renderItem={render}
        keyExtractor={file => file.name}
        contentContainerStyle={s.list}
        initialNumToRender={FIRST_FILES}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={mine.truncated || shown.cut ? <Note text="This is only the start. See the rest on the computer." /> : undefined}
      />
    );
  };
  return (
    <View style={s.view}>
      <PageHead title="Changes" line={mine && files.length ? totalsLine(totals.files, totals.insertions, totals.deletions) : agent ? agent.name : undefined} lineColor={t.textMuted} onBack={pop} action={files.length ? { icon: 'copy', label: 'copy the changes', run: copy } : undefined} />
      <View style={{ flex: 1 }}>{body()}</View>
      {files.length && agent && agent.branch ? (
        <View style={[s.foot, { paddingBottom: insets.bottom + FOOT_END }]}>
          <Button kind="primary" text="Merge into the project" disabled={!live} onPress={() => askMerge(scope, agent, pop)} />
        </View>
      ) : null}
    </View>
  );
}
