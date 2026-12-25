import { StyleSheet, View } from 'react-native';

import { push } from '../../core/nav';
import { bypassAsk, engineName, enableBypassConfirm, MODE_NAMES, needsBypassConfirm, projectRows, startChoice } from '../../core/octo';
import type { AgentView, Mode } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import { folderName } from '../../core/task';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { openEngine } from '../../sheets/Engine';
import { openProject } from '../../sheets/Project';
import { kindColor } from '../../theme/kinds';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono } from '../../theme/type';
import { Card, Row, ToggleRow } from '../../ui/Card';
import { SectionHead } from '../../ui/Head';
import { Note, PageScroll, Trouble } from '../../ui/PageScroll';
import { ProviderMark } from '../../ui/ProviderMark';
import { Modes } from './Modes';

const ROW = 68;
const NO_AGENTS: AgentView[] = [];
const styles = (_t: Theme) => StyleSheet.create({ mark: mono(17) });

export function OctoSettings() {
  const t = useTheme();
  const s = useStyles(styles);
  const scope = useHere();
  const { link, workspace } = scope;
  const { octo } = workspace;
  const view = useStore(octo.view);
  const agents = useSelect(link.store, state => state.overview?.agents) || NO_AGENTS;
  if (!view) {
    return (
      <PageScroll title="Octo settings">
        <Trouble text="Can't reach Octo on the computer now." />
      </PageScroll>
    );
  }
  const pick = (mode: Mode) => {
    if (mode === view.mode) return;
    if (needsBypassConfirm(mode, view.mode)) openConfirm(bypassAsk(null), () => octo.setMode(mode), { stay: 'Not now', kind: 'warn' });
    else octo.setMode(mode);
  };
  const flip = (on: boolean) => {
    const engine = startChoice(view, null);
    const start = () => (view.primary || !engine ? octo.setEnabled(true) : octo.turnOn(engine, view.mode));
    if (!on) octo.setEnabled(false);
    else if (enableBypassConfirm(view)) openConfirm(bypassAsk(null), start, { stay: 'Not now', kind: 'warn' });
    else start();
  };
  const engine = view.primary;
  const projects = projectRows(agents, view).length;
  return (
    <PageScroll title="Octo settings">
      <Card>
        <ToggleRow last title={view.enabled ? 'Octo is on' : 'Octo is off'} on={view.enabled} flip={flip} />
      </Card>
      <SectionHead inset title="How far can it go?" />
      <Card>
        <Modes chosen={view.mode} onPick={pick} />
      </Card>
      <SectionHead inset title="How it thinks" />
      <Card>
        <Row
          tall={ROW}
          lead={engine ? <View style={{ width: 22 }}><ProviderMark kind={engine} size={22} style={[s.mark, { color: kindColor(t, engine) }]} /></View> : undefined}
          icon={engine ? undefined : 'octo'}
          title={engine ? engineName(engine) : 'Pick who thinks for it'}
          text={view.secondary ? `If it fails: ${engineName(view.secondary)}` : 'No one takes over if it fails'}
          more
          onPress={() => openEngine(scope)}
        />
        <Row tall={ROW} icon="pencil" title="Your rules" text="What it must always follow" more onPress={() => push({ name: 'rules', project: null })} />
        <Row last icon="folder" title="By project" value={projects ? String(projects) : null} more onPress={() => push({ name: 'projects' })} />
      </Card>
    </PageScroll>
  );
}

export function Projects() {
  const scope = useHere();
  const { link, workspace } = scope;
  const view = useStore(workspace.octo.view);
  const agents = useSelect(link.store, state => state.overview?.agents) || NO_AGENTS;
  const rows = view ? projectRows(agents, view) : [];
  return (
    <PageScroll title="By project" line="Each one can have its own way">
      {rows.length ? (
        <Card>
          {rows.map((row, index) => (
            <Row key={row.project} tall={ROW} icon="folder" title={folderName(row.project)} text={MODE_NAMES[row.mode]} more last={index === rows.length - 1} onPress={() => openProject(scope, row.project)} />
          ))}
        </Card>
      ) : (
        <Trouble text="Projects show up here when an agent works in one." />
      )}
      {view ? <Note text={`New projects start with "${MODE_NAMES[view.mode]}".`} /> : null}
    </PageScroll>
  );
}
