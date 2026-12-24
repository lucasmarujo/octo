import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { recentFolders, templateLine, triggerText } from '../core/bots';
import { home } from '../core/nav';
import type { AgentKind, Template } from '../core/protocol';
import { folderOf } from '../core/task';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Button } from '../ui/Button';
import { Mascot } from '../ui/Mascot';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openWhere } from './Where';

const FACE = 56;
const SHOWN = 3;

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    text: { ...sans(17, 400, 25), color: t.text },
    head: { ...sans(15, 600, 20), color: t.text },
    note: { ...sans(15, 400, 20), color: t.waiting },
    off: { ...sans(15, 400, 20), color: t.textMuted, textAlign: 'center' },
  });

export function draftAgent(scope: HereScope): AgentKind {
  const who = scope.workspace.currentWho();
  if (who !== 'terminal') return who;
  return scope.workspace.overview()?.kinds.find(kind => kind !== 'terminal') || 'claude';
}

type Props = {
  scope: HereScope;
  text: string;
  notes: string[];
  first: string;
  add: (folder: string) => void;
  again: (folder: string) => void;
};

function Body({ scope, text, notes, first, add, again }: Props) {
  const s = useStyles(styles);
  const [folder, setFolder] = useState(first);
  const folders = [...new Set([first, ...recentFolders(scope.workspace.agents())])].filter(Boolean).slice(0, SHOWN);
  return (
    <View style={s.all}>
      <Text style={s.text}>{text}</Text>
      {notes.map(note => (
        <Text key={note} style={s.note}>
          {note}
        </Text>
      ))}
      <View>
        <Text style={s.head}>In which folder?</Text>
        <Menu>
          {folders.map(path => {
            const { name, inside } = folderOf(path);
            return <Item key={path} text={name} value={path === folder ? null : inside} tick={path === folder} onPress={() => setFolder(path)} />;
          })}
          <Item icon="folder" text="Another one" more onPress={() => openWhere({ scope, current: folder, pick: again, back: () => {} })} />
        </Menu>
      </View>
      <Button
        kind="primary"
        text="Add this bot"
        onPress={() => {
          add(folder);
          closeSheet();
          home('bots');
        }}
      />
      <Text style={s.off}>It starts turned off. You turn it on.</Text>
    </View>
  );
}

export function openTemplate(scope: HereScope, template: Template, folder = scope.workspace.currentWhere()): void {
  const bot = { id: -1, avatarSeed: template.avatarSeed, avatarColor: template.avatarColor };
  openSheet({
    title: template.name,
    text: templateLine(template),
    lead: <Mascot bot={bot} mood="idle" size={FACE} />,
    content: <Body scope={scope} text={template.description} notes={[]} first={folder} add={picked => scope.bots.install(template, picked, draftAgent(scope))} again={picked => openTemplate(scope, template, picked)} />,
  });
}

export function openDraft(scope: HereScope, folder?: string): void {
  const drafted = scope.bots.store.get().draft;
  if (!drafted) return;
  const { draft, notes } = drafted;
  openSheet({
    title: draft.name,
    text: triggerText(draft),
    lead: <Mascot bot={{ id: -1, avatarSeed: draft.name }} mood="idle" size={FACE} />,
    content: <Body scope={scope} text={draft.instructions} notes={notes} first={folder || draft.folder} add={picked => scope.bots.saveDraft(picked)} again={picked => openDraft(scope, picked)} />,
  });
}
