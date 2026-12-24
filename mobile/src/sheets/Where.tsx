import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { atLeast } from '../core/chat';
import { write } from '../core/nav';
import type { Dir, FolderHit } from '../core/protocol';
import { folderOf, lately, tidyPath } from '../core/task';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import { useTheme } from '../theme/ThemeContext';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Bones } from '../ui/Bones';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Item, Menu } from '../ui/Menu';
import { Round } from '../ui/Round';
import { closeSheet, openSheet } from '../ui/Sheet';

export type Picking = {
  scope: HereScope;
  current: string;
  pick: (path: string) => void;
  back?: () => void;
};

type Listing = {
  path: string;
  parent: string | null;
  dirs: Dir[];
  missing: boolean;
};

const SEARCH_DELAY = 250;
const HOME = '~';
const FOLDERS_SINCE = [0, 2, 34];

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 26, paddingHorizontal: 18, backgroundColor: t.surfaceRaised },
    input: { ...sans(17, 400, 22), flex: 1, minWidth: 0, padding: 0, color: t.text },
    head: { ...sans(15, 600, 20), color: t.text, paddingVertical: 4 },
    path: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pathText: { ...sans(16, 400, 22), color: t.textMuted, flex: 1 },
    none: { ...sans(16, 400, 22), color: t.textMuted, paddingVertical: 12 },
  });

function choose({ pick, back }: Picking, path: string): void {
  pick(path);
  if (back) back();
  else closeSheet();
}

function Start(picking: Picking) {
  const { scope, current } = picking;
  const t = useTheme();
  const s = useStyles(styles);
  const { workspace } = scope;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<FolderHit[] | null>(null);
  const asked = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const stop = workspace.watchFolders(news => {
      if (news.type === 'folderSearch' && asked.current && news.query === asked.current) setHits(news.hits);
    });
    return () => {
      stop();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [workspace]);

  const type = (text: string) => {
    setQuery(text);
    const clean = text.trim();
    asked.current = clean;
    if (timer.current) clearTimeout(timer.current);
    setHits(null);
    if (clean) timer.current = setTimeout(() => workspace.search(HOME, clean), SEARCH_DELAY);
  };
  const searching = query.trim() !== '';
  const list = searching ? (hits || []).map(hit => folderOf(hit.path)) : lately(workspace.agents(), current);
  return (
    <View style={s.all}>
      <View style={s.search}>
        <Icon name="search" size={20} color={t.textMuted} />
        <TextInput value={query} onChangeText={type} placeholder="Search folders" placeholderTextColor={t.textMuted} selectionColor={t.accent} cursorColor={t.accent} keyboardAppearance={t.light ? 'light' : 'dark'} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search" style={s.input} accessibilityLabel="Search folders" />
      </View>
      {searching && !hits ? <Bones count={3} /> : null}
      {searching && hits && !hits.length ? <Text style={s.none}>No folder with that name.</Text> : null}
      {list.length ? (
        <View>
          {searching ? null : <Text style={s.head}>Used lately</Text>}
          <Menu>
            {list.map(folder => (
              <Item key={folder.path} strong icon="folder" text={folder.name} detail={folder.inside || null} tick={folder.path === current} onPress={() => choose(picking, folder.path)} />
            ))}
          </Menu>
        </View>
      ) : null}
    </View>
  );
}

function Look({ picking, path }: { picking: Picking; path: string }) {
  const { scope } = picking;
  const s = useStyles(styles);
  const { workspace, link } = scope;
  const [listing, setListing] = useState<Listing | null>(null);

  useEffect(() => {
    const stop = workspace.watchFolders(news => {
      if (news.type === 'folders') setListing({ path: news.path, parent: news.parent, dirs: news.dirs, missing: news.missing });
    });
    workspace.browse(path);
    return stop;
  }, [workspace, path]);

  const up = listing && listing.parent;
  const makeIn = listing ? listing.path : path;
  const make = () => {
    closeSheet();
    write({
      title: 'New folder',
      placeholder: 'my-project',
      hint: `It goes inside ${tidyPath(makeIn)}.`,
      done: name => {
        const stop = workspace.watchFolders(news => {
          if (news.type !== 'folderMade') return;
          stop();
          if (news.problem) scope.workspace.report(news.problem);
          else picking.pick(news.path);
        });
        workspace.makeFolder(makeIn, name);
        picking.back?.();
      },
    });
  };
  return (
    <View style={s.all}>
      <View style={s.path}>
        <Round icon="back" label="back" onPress={() => (up ? browse(picking, up) : openWhere(picking))} />
        <Text style={s.pathText} numberOfLines={1}>
          {up ? `Back to ${folderOf(up).name === HOME ? 'your home folder' : folderOf(up).name}` : 'Back to the ones used lately'}
        </Text>
      </View>
      {!listing ? <Bones count={4} /> : null}
      {listing && !listing.dirs.length ? <Text style={s.none}>{listing.missing ? 'This folder is not there anymore.' : 'No folders inside.'}</Text> : null}
      <Menu>
        {(listing?.dirs || []).map(dir => (
          <Item key={dir.path} icon="folder" text={dir.name} value={dir.folders ? `${dir.folders} ${dir.folders === 1 ? 'folder' : 'folders'}` : null} more={dir.folders === undefined} onPress={() => browse(picking, dir.path)} />
        ))}
        {listing && atLeast(link.version, FOLDERS_SINCE) ? <Item icon="plus" text="New folder here" onPress={make} /> : null}
      </Menu>
    </View>
  );
}

function browse(picking: Picking, path: string): void {
  openSheet({
    title: tidyPath(path),
    content: <Look picking={picking} path={path} />,
    foot: <Button kind="primary" text={`Use ${folderOf(path).name}`} label={`Use ${tidyPath(path)}`} onPress={() => choose(picking, path)} />,
  });
}

export function openWhere(picking: Picking): void {
  openSheet({
    title: 'In which folder?',
    content: <Start {...picking} />,
    foot: <Button text="Look in all folders" onPress={() => browse(picking, HOME)} />,
  });
}
