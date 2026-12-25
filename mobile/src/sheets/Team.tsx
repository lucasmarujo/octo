import { membersOf } from '../core/groups';
import { push } from '../core/nav';
import type { GroupView } from '../core/protocol';
import type { HereScope } from '../shell/Here';
import { Mascot } from '../ui/Mascot';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';
import { openConfirm } from './Confirm';

const FACE = 40;

export function openTeam(scope: HereScope, group: GroupView): void {
  const members = membersOf(group, scope.bots.store.get().bots);
  const clear = () => openConfirm({ title: 'Clear the conversation?', text: 'The team forgets what you talked about.', action: 'Clear' }, () => scope.bots.clearGroupChat());
  openSheet({
    title: group.name,
    text: group.instructions || null,
    content: (
      <Menu>
        {members.map(bot => (
          <Item
            key={bot.id}
            strong
            lead={<Mascot bot={bot} mood="idle" size={FACE} />}
            text={bot.name}
            detail={bot.id === group.lead ? 'Leads the team' : null}
            more
            onPress={() => {
              closeSheet();
              push({ name: 'bot', bot: bot.id });
            }}
          />
        ))}
        <Item icon="trash" danger text="Clear the conversation" onPress={clear} />
      </Menu>
    ),
  });
}
