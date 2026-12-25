import { normalizeHex } from './accent';
import type { ThemeChoice } from './model';
import { DEFAULT_THEME, THEME_CHOICES } from './model';
import { load, save } from './storage';
import { Store } from './store';

export type AgentView = 'chat' | 'terminal';

export type AlertPrefs = {
  requests: boolean;
  finished: boolean;
  bots: boolean;
  plans: boolean;
};

export type Settings = {
  theme: ThemeChoice;
  accent: string | null;
  opens: AgentView;
  computer: string | null;
  haptics: boolean;
  reduced: boolean;
  alerts: AlertPrefs;
  lockScreen: boolean;
};

const NAME = 'settings';
const ALERTS: AlertPrefs = { requests: true, finished: true, bots: true, plans: false };
const DEFAULTS: Settings = { theme: DEFAULT_THEME, accent: null, opens: 'chat', computer: null, haptics: true, reduced: false, alerts: ALERTS, lockScreen: true };

export const settings = new Store<Settings>(DEFAULTS);

function readAlerts(saved: Partial<AlertPrefs> | undefined): AlertPrefs {
  const source = saved || {};
  const read = (key: keyof AlertPrefs) => (typeof source[key] === 'boolean' ? (source[key] as boolean) : ALERTS[key]);
  return { requests: read('requests'), finished: read('finished'), bots: read('bots'), plans: read('plans') };
}

export function readSettings(saved: Partial<Settings> | null): Settings {
  const source = saved || {};
  return {
    theme: THEME_CHOICES.includes(source.theme as ThemeChoice) ? (source.theme as ThemeChoice) : DEFAULTS.theme,
    accent: normalizeHex(source.accent),
    opens: source.opens === 'terminal' ? 'terminal' : DEFAULTS.opens,
    computer: typeof source.computer === 'string' ? source.computer : null,
    haptics: source.haptics !== false,
    reduced: source.reduced === true,
    alerts: readAlerts(source.alerts),
    lockScreen: source.lockScreen !== false,
  };
}

export async function loadSettings(): Promise<void> {
  settings.set(readSettings(await load<Partial<Settings>>(NAME)));
}

export function changeSettings(part: Partial<Settings>): void {
  settings.patch(part);
  save(NAME, settings.get()).catch(() => {});
}
