import { followable, following } from '../core/activity';
import { alive, mergeAsk, removeAsk, stopAsk, title } from '../core/agents';
import { closePage, nav, push, write } from '../core/nav';
import type { AgentView } from '../core/protocol';
import { activities } from '../core/runtime';
import { useSelect } from '../core/store';
import { filesShort, muted } from '../core/talk';
import { tidyPath } from '../core/task';
import type { HereScope } from '../shell/Here';
import { AgentMark } from '../ui/AgentMark';
import { Item, Menu } from '../ui/Menu';
import { closeSheet, openSheet } from '../ui/Sheet';
import { toast } from '../ui/Toast';
import { openConfirm } from './Confirm';

const LEAD = 40;
const LIVE_ACTIVITIES_OFF = 'Live Activities are off for Octo in the settings of the phone. Alerts still reach you.';

function closeAgent(id: number): void {
  const entry = nav.get().pages.find(item => item.page.name === 'agent' && item.page.agent === id);
  if (entry) closePage(entry.key);
}

function FollowItem({ scope, agent, last }: { scope: HereScope; agent: AgentView; last?: boolean }) {
  const { link, workspace } = scope;
  const overview = workspace.overview();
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
  return <Item icon="phone" last={last} text={followed ? 'Take off the Lock Screen' : 'Show on Lock Screen'} onPress={press} />;
}

export type ModeItem = {
  text: string;
  run: () => void;
};

function Body({ scope, id, mode }: { scope: HereScope; id: number; mode?: ModeItem }) {
  const { link, workspace } = scope;
  const overview = useSelect(link.store, state => state.overview);
  const agent = overview?.agents.find(item => item.id === id) || null;
  if (!agent) return null;
  const act = (run: () => void) => () => {
    closeSheet();
    run();
  };
  const shown = activities.supported() && followable(overview, agent);
  const quiet = muted(overview, id, link.now());
  return (
    <Menu>
      {agent.branch ? <Item icon="file" text="See changes" value={filesShort(agent)} onPress={act(() => push({ name: 'changes', agent: id }))} /> : null}
      {agent.branch && agent.changes?.files ? <Item icon="merge" text="Merge" onPress={() => openConfirm(mergeAsk(agent), () => workspace.send({ type: 'merge', agent: id }), { stay: 'Not now', kind: 'primary' })} /> : null}
      {mode ? <Item icon="terminal" text={mode.text} onPress={act(mode.run)} /> : null}
      {alive(agent) ? null : <Item icon="recover" text="Start it again" detail="It goes on from where it stopped" onPress={act(() => workspace.send({ type: 'restart', agent: id }))} />}
      {shown ? <FollowItem scope={scope} agent={agent} /> : null}
      {overview?.mutes ? <Item icon="bell" text={quiet ? 'Alert me again' : 'Stop alerting me about it'} onPress={act(() => workspace.send({ type: quiet ? 'unmute' : 'mute', target: { kind: 'agent', value: id } }))} /> : null}
      <Item
        icon="pencil"
        text="Rename"
        onPress={act(() =>
          write({
            title: 'Rename',
            initial: agent.name,
            hint: 'Pick a short name you will remember.',
            done: name => {
              if (name !== agent.name) workspace.send({ type: 'rename', agent: id, name });
            },
          }),
        )}
      />
      {alive(agent) ? (
        <Item icon="square" danger text="Stop" onPress={() => openConfirm(stopAsk(agent), () => workspace.send({ type: 'stop', agent: id }), { stay: 'Keep working' })} />
      ) : (
        <Item
          icon="trash"
          danger
          text="Remove"
          onPress={() =>
            openConfirm(removeAsk(agent), () => {
              workspace.send({ type: 'remove', agent: id });
              closeAgent(id);
            })
          }
        />
      )}
    </Menu>
  );
}

function aboutAgent(agent: AgentView): string {
  const where = `${title(agent.kind)} in ${tidyPath(agent.cwd)}`;
  const facts = [where, agent.model, agent.branch, agent.profile?.name].filter(Boolean).join(', ');
  return [facts, ...(agent.notes || [])].join('\n');
}

export function openAgentMenu(scope: HereScope, id: number, mode?: ModeItem): void {
  const agent = scope.workspace.findAgent(id);
  if (!agent) return;
  openSheet({
    title: agent.name,
    text: aboutAgent(agent),
    lead: <AgentMark kind={agent.kind} state="still" size={LEAD} on="surface" />,
    content: <Body scope={scope} id={id} mode={mode} />,
  });
}
