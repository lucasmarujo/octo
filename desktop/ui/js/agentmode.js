import { UI_KINDS } from './chat.js';
import { activeDevice, deviceStorage } from './device.js';
import { versionAtLeast } from './format.js';
import { state } from './state.js';

const MODE_KEY = 'octo.uiMode';
const PANEL_KEY = 'octo.agentPanel';
const CONVERSATIONS_SINCE = '0.2.80';
export const CLI = 'cli';
export const UI = 'ui';
export const DETAILS = 'details';
export const MAP = 'map';

export const conversationsCapable = () => !activeDevice() || versionAtLeast(state.version, CONVERSATIONS_SINCE);
export const chatCapable = (agent) => UI_KINDS.includes(agent.kind) && conversationsCapable();

function inUi() {
  const stored = deviceStorage.json(MODE_KEY, []);
  return Array.isArray(stored) ? stored.filter(Number.isInteger) : [];
}

export function agentMode(agent) {
  return chatCapable(agent) && inUi().includes(agent.id) ? UI : CLI;
}

export function setAgentMode(agent, mode, living = null) {
  const others = inUi().filter((id) => id !== agent.id && (!living || living.includes(id)));
  deviceStorage.set(MODE_KEY, JSON.stringify(mode === UI ? [...others, agent.id] : others));
}

export const agentPanel = () => (conversationsCapable() && deviceStorage.get(PANEL_KEY) === MAP ? MAP : DETAILS);
export const setAgentPanel = (panel) => deviceStorage.set(PANEL_KEY, panel === MAP ? MAP : null);
