import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { MentionOption } from '../../core/groups';
import { insertMention, membersOf, mentionOptions, mentionParts, messageMood, statusText } from '../../core/groups';
import { pop } from '../../core/nav';
import type { GroupMessage } from '../../core/protocol';
import { money } from '../../core/spend';
import { useSelect, useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { openTeam } from '../../sheets/Team';
import { useStyles } from '../../theme/styles';
import type { Theme } from '../../theme/tokens';
import { Appear } from '../../ui/Appear';
import { Mark } from '../../ui/Brand';
import { Card } from '../../ui/Card';
import type { ComposerHandle } from '../../ui/Composer';
import { PageHead } from '../../ui/Head';
import { Mascot } from '../../ui/Mascot';
import { Item, Menu } from '../../ui/Menu';
import { Trouble } from '../../ui/PageScroll';
import { useBots, useKept } from './parts';
import { Between, Mine, Room, Theirs } from './Room';

const PICK = 28;
const OPTIONS = 5;

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    mention: { color: t.accent },
  });

const keyOf = (message: GroupMessage, index: number): string => `${index}:${message.author}`;

export function GroupTalk({ id }: { id: number }) {
  const s = useStyles(styles);
  const scope = useHere();
  const { link, bots: feed } = scope;
  useBots('group', id);
  const { bots, groups, groupDetail, groupChat, sending, selectedGroup } = useStore(feed.store);
  const live = useSelect(link.store, state => state.phase === 'live');
  const group = useKept((groupDetail && groupDetail.id === id ? groupDetail : groups?.find(item => item.id === id)) || null);
  const messages = useKept(selectedGroup === id ? groupChat : null);
  const opened = useRef<number | null>(null);
  if (messages && opened.current === null) opened.current = messages.length;
  const [text, setText] = useState('');
  const box = useRef<ComposerHandle>(null);
  const members = useMemo(() => (group ? membersOf(group, bots) : []), [group, bots]);
  const names = useMemo(() => members.map(bot => bot.name), [members]);
  const fresh = opened.current !== null && (messages?.length || 0) > opened.current;
  const draw = useCallback(
    (message: GroupMessage, newest: boolean) => {
      if (message.author === 'user') {
        return (
          <Mine>
            {mentionParts(message.text, names).map((part, index) => (
              <Text key={index} style={part.mention ? s.mention : null}>
                {part.text}
              </Text>
            ))}
          </Mine>
        );
      }
      if (!message.bot) return <Between text={message.text} />;
      const who = message.bot;
      const busy = message.status === 'thinking' || message.status === 'queued';
      return <Theirs bot={members.find(bot => bot.id === who.id) || { id: who.id }} name={who.name} mood={messageMood(message, link.now())} text={busy ? statusText(message) : message.text} state={busy ? 'busy' : message.status === 'failed' ? 'failed' : 'said'} arrive={newest && fresh} />;
    },
    [names, members, link, fresh, s],
  );
  if (!group) {
    return (
      <View style={s.view}>
        <PageHead title="Team" onBack={pop} />
        {groups ? <Trouble text="This team is not here anymore." /> : null}
      </View>
    );
  }
  const options = mentionOptions(text, members).slice(0, OPTIONS);
  const pick = (option: MentionOption) => box.current?.fill(insertMention(text, option.name));
  const above = options.length ? (
    <Appear>
      <Card>
        <Menu>
          {options.map(option => (
            <Item key={option.key} lead={option.bot ? <Mascot bot={option.bot} mood="idle" size={PICK} /> : <Mark size={PICK} />} text={option.bot ? option.name : 'Everyone'} onPress={() => pick(option)} />
          ))}
        </Menu>
      </Card>
    </Appear>
  ) : null;
  const count = `${group.members.length} ${group.members.length === 1 ? 'bot' : 'bots'}`;
  return (
    <View style={s.view}>
      <PageHead title={group.name} line={group.spentToday ? `${count}, ${money(group.spentToday)} today` : count} onBack={pop} action={{ icon: 'dots', label: 'more about this team', run: () => openTeam(scope, group) }} />
      <Room box={box} messages={messages} draw={draw} keyOf={keyOf} title={`Talk to ${group.name}`} text="Write @ to pick who answers." placeholder={live ? 'Message' : 'Reconnecting'} disabled={!live || sending} onSend={typed => feed.sayGroup(typed)} onText={setText} above={above} />
    </View>
  );
}
