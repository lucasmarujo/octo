import { StyleSheet, Text, View } from 'react-native';

import { followable, following } from '../core/activity';
import { alive, elapsed, label, status } from '../core/agents';
import model from '../core/model';
import type { AgentView } from '../core/protocol';
import { activities } from '../core/runtime';
import type { DeviceScope } from '../screens/device/context';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { mono } from '../theme/type';
import { Icon } from '../ui/Icon';
import { Brand } from '../ui/Brand';
import { ArmedOption, Group, Option } from '../ui/Option';
import { closeSheet, openSheet, SheetScroll } from '../ui/Sheet';
import { toast } from '../ui/Toast';
import { openPrompt } from './Prompt';

const LEAD = 40;
const LIVE_ACTIVITIES_OFF = 'Live Activities are off for Octo in Settings. Notifications still reach you.';

function FollowOption({ scope, agent }: { scope: DeviceScope; agent: AgentView }) {
  const { link, workspace } = scope;
  const s = useStyles(styles);
  const overview = workspace.overview();
  if (!activities.supported() || !followable(overview, agent)) return null;
  const now = link.now();
  const followed = following(overview, agent.id, now);
  const press = () => {
    closeSheet();
    if (followed) {
      workspace.send({ type: 'unfollow', agent: agent.id });
      return;
    }
    if (!activities.begin(link.id, agent, now)) {
      toast(LIVE_ACTIVITIES_OFF, 'warn');
      return;
    }
    workspace.send({ type: 'follow', agent: agent.id });
  };
  return (
    <Group>
      <Option
        icon={color => <View style={[s.ring, { borderColor: color }]} />}
        iconTone="accent"
        text={followed ? 'Stop following on iPhone' : 'Follow on iPhone'}
        detail={followed ? undefined : 'Lock Screen and Dynamic Island until the task ends'}
        onPress={press}
      />
    </Group>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    trail: { flexDirection: 'row', flexShrink: 0 },
    trailText: mono(12),
    square: { width: 11, height: 11, borderRadius: 3 },
    ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 2.5 },
    green: { color: t.done },
    red: { color: t.lost },
  });

function MenuBody({ scope, agent }: { scope: DeviceScope; agent: AgentView }) {
  const { workspace } = scope;
  const s = useStyles(styles);
  const changes = agent.changes && agent.changes.files ? agent.changes : null;
  const branch = agent.branch;
  const act = (run: () => void) => () => {
    run();
    closeSheet();
  };
  return (
    <SheetScroll>
      <Group>
        <Option
          icon={color => <Icon name="pencil" size={16} color={color} />}
          text="Rename"
          chevron
          onPress={() => openPrompt('Rename', 'new name', agent.name, name => workspace.send({ type: 'rename', agent: agent.id, name }))}
        />
        {branch ? (
          <Option
            icon={color => <Icon name="diff" size={16} color={color} />}
            iconTone="link"
            text="View changes"
            chevron
            trail={
              changes ? (
                <View style={s.trail}>
                  <Text style={[s.trailText, s.green]}>{`+${changes.insertions} `}</Text>
                  <Text style={[s.trailText, s.red]}>{`−${changes.deletions}`}</Text>
                </View>
              ) : undefined
            }
            onPress={() => {
              closeSheet();
              workspace.send({ type: 'diff', agent: agent.id });
            }}
          />
        ) : null}
        {branch ? (
          <ArmedOption
            icon={color => <Icon name="merge" size={16} color={color} />}
            iconTone="accent"
            tone="current"
            text={`Merge ${branch}`}
            armed="Tap again to merge"
            action={act(() => workspace.send({ type: 'merge', agent: agent.id }))}
          />
        ) : null}
        {agent.state === 'lost' ? (
          <Option
            icon={color => <Icon name="recover" size={16} color={color} />}
            iconTone="green"
            text="Recover"
            detail="start it again where it stopped"
            onPress={() => {
              closeSheet();
              workspace.send({ type: 'recover', session: agent.session });
            }}
          />
        ) : null}
      </Group>
      <FollowOption scope={scope} agent={agent} />
      <Group>
        {alive(agent) ? (
          <ArmedOption
            icon={color => <View style={[s.square, { backgroundColor: color }]} />}
            text="Stop agent"
            armed="Tap again to stop"
            action={act(() => workspace.send({ type: 'stop', agent: agent.id }))}
          />
        ) : (
          <ArmedOption
            icon={color => <Icon name="trash" size={16} color={color} />}
            text={`Remove ${agent.name}`}
            armed="Tap again to remove"
            action={act(() => {
              workspace.send({ type: 'remove', agent: agent.id });
              workspace.leaveAgent();
            })}
          />
        )}
      </Group>
    </SheetScroll>
  );
}

export function openAgentMenu(scope: DeviceScope): void {
  const { link, workspace } = scope;
  const agent = workspace.findAgent(workspace.store.get().agent);
  if (!agent) return;
  const mark = status(agent);
  const time = elapsed(agent, link.now());
  openSheet({
    title: agent.name,
    sub: `${label(agent.kind)} · ${mark.word}${time ? ` ${time}` : ''}`,
    lead: <Brand mood={model.moodOf([agent])} size={LEAD} />,
    agentHead: true,
    content: <MenuBody scope={scope} agent={agent} />,
  });
}
