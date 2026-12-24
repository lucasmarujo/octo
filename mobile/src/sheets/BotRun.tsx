import { StyleSheet, Text, View } from 'react-native';

import { costText, durationText, runLine, startedBy, whenText } from '../core/bots';
import { push } from '../core/nav';
import type { BotRun } from '../core/protocol';
import { Said } from '../screens/agent/Said';
import type { HereScope } from '../shell/Here';
import { useStyles } from '../theme/styles';
import type { Theme } from '../theme/tokens';
import { sans } from '../theme/type';
import { Button } from '../ui/Button';
import { closeSheet, openSheet } from '../ui/Sheet';

const styles = (t: Theme) =>
  StyleSheet.create({
    all: { gap: 16 },
    fact: { flexDirection: 'row', justifyContent: 'space-between' },
    factText: { ...sans(16, 400, 22), color: t.textMuted },
    factValue: { ...sans(16, 500, 22), color: t.text },
  });

function Fact({ text, value }: { text: string; value: string }) {
  const s = useStyles(styles);
  return (
    <View style={s.fact}>
      <Text style={s.factText}>{text}</Text>
      <Text style={s.factValue}>{value}</Text>
    </View>
  );
}

function Body({ run }: { run: BotRun }) {
  const s = useStyles(styles);
  const started = startedBy(run);
  return (
    <View style={s.all}>
      {run.summary ? <Said text={run.summary} /> : null}
      <View>
        {run.duration ? <Fact text="Took" value={durationText(run.duration)} /> : null}
        {started ? <Fact text="Started" value={started} /> : null}
        {run.cost || run.unpriced ? <Fact text="Cost" value={costText(run)} /> : null}
      </View>
    </View>
  );
}

export function openRun(scope: HereScope, run: BotRun, now: number): void {
  const agent = typeof run.agent === 'number' ? scope.workspace.findAgent(run.agent) : null;
  const go = () => {
    closeSheet();
    push({ name: 'agent', agent: agent!.id });
  };
  openSheet({ title: run.summary ? whenText(run.at, now) : runLine(run).text, text: run.summary ? null : whenText(run.at, now), content: <Body run={run} />, foot: agent ? <Button text="See how it did it" onPress={go} /> : undefined });
}
