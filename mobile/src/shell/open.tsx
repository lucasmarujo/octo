import type React from 'react';

import type { Page } from '../core/nav';
import { AgentPage } from '../screens/agent/AgentPage';
import { Changes } from '../screens/agent/Changes';
import { HelperPage } from '../screens/agent/HelperPage';
import { Resting } from '../screens/agents/Resting';
import { BotAsk } from '../screens/bots/BotAsk';
import { BotPage } from '../screens/bots/BotPage';
import { BotTalk } from '../screens/bots/BotTalk';
import { Describe } from '../screens/bots/Describe';
import { GroupTalk } from '../screens/bots/GroupTalk';
import { NewBot } from '../screens/bots/NewBot';
import { Activity } from '../screens/octo/Activity';
import { Answers } from '../screens/octo/Answers';
import { Rules } from '../screens/octo/Rules';
import { OctoSettings, Projects } from '../screens/octo/Settings';
import { Connected } from '../screens/start/Connected';
import { Scan } from '../screens/start/Scan';
import { Task } from '../screens/task/Task';
import { Write } from '../screens/Write';
import { Alerts } from '../screens/you/Alerts';
import { Apps } from '../screens/you/Apps';
import { Computers } from '../screens/you/Computers';
import { Limits } from '../screens/you/Limits';
import { Look } from '../screens/you/Look';
import { Spending } from '../screens/you/Spending';

export function openPage(page: Page): React.ReactNode {
  switch (page.name) {
    case 'agent':
      return <AgentPage id={page.agent} />;
    case 'helper':
      return <HelperPage agent={page.agent} helper={page.helper} />;
    case 'changes':
      return <Changes id={page.agent} />;
    case 'resting':
      return <Resting />;
    case 'task':
      return <Task text={page.text} />;
    case 'write':
      return <Write spec={page.spec} />;
    case 'scan':
      return <Scan replace={page.replace} />;
    case 'connected':
      return <Connected device={page.device} />;
    case 'answers':
      return <Answers />;
    case 'activity':
      return <Activity />;
    case 'octoSettings':
      return <OctoSettings />;
    case 'projects':
      return <Projects />;
    case 'rules':
      return <Rules project={page.project} />;
    case 'bot':
      return <BotPage id={page.bot} />;
    case 'botTalk':
      return <BotTalk id={page.bot} />;
    case 'botAsk':
      return <BotAsk id={page.bot} />;
    case 'group':
      return <GroupTalk id={page.group} />;
    case 'newBot':
      return <NewBot />;
    case 'describe':
      return <Describe />;
    case 'limits':
      return <Limits />;
    case 'spending':
      return <Spending />;
    case 'apps':
      return <Apps />;
    case 'computers':
      return <Computers />;
    case 'alerts':
      return <Alerts />;
    case 'look':
      return <Look />;
  }
}
