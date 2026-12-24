import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { title } from '../../core/agents';
import type { AgentKind, SpendCut, SpendReport } from '../../core/protocol';
import type { SpendPeriod } from '../../core/spend';
import { activeDays, bars, countOf, dayLabel, dayModelsLine, isEmpty, modelName, money, peak, PERIODS, shown, tokenText, tokenTotal, unpricedNote } from '../../core/spend';
import { useStore } from '../../core/store';
import { useHere } from '../../shell/Here';
import { mix } from '../../theme/color';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans, tracking } from '../../theme/type';
import { Bones } from '../../ui/Bones';
import { Card, Row } from '../../ui/Card';
import { Choices } from '../../ui/Choices';
import { Count, GrowBar } from '../../ui/Count';
import { SectionHead } from '../../ui/Head';
import { Note, PageScroll, Trouble } from '../../ui/PageScroll';
import { Press } from '../../ui/Press';
import { ProviderMark } from '../../ui/ProviderMark';

const CHART = 110;
const MARK = 22;
const REST = 50;
const FEW = 60;

const styles = (t: Theme) =>
  StyleSheet.create({
    total: { gap: 2, paddingTop: 14, paddingBottom: 4, paddingHorizontal: 4 },
    sum: { ...sans(52, 700, 58), ...tracking(52, -0.03), color: t.text, fontVariant: ['tabular-nums'] },
    muted: { ...sans(16, 400, 22), color: t.textMuted },
    chart: { gap: 10, padding: 4 },
    plot: { flexDirection: 'row', alignItems: 'flex-end', height: CHART },
    slot: { flex: 1, height: CHART, justifyContent: 'flex-end' },
    axis: { flexDirection: 'row', gap: 12 },
    axisText: { ...sans(15, 400, 20), color: t.textMuted },
    grow: { flex: 1 },
  });

function Chart({ report }: { report: SpendReport }) {
  const t = useTheme();
  const s = useStyles(styles);
  const [picked, setPicked] = useState<string | null>(null);
  if (report.days.length < 2) return null;
  const top = peak(report);
  const most = report.days.find(day => day.cost === top);
  const day = report.days.find(item => item.day === picked);
  const lit = picked || (top > 0 ? most?.day : null);
  const rest = mix(t.accent, REST, t.bg);
  const gap = report.days.length > FEW ? 0 : 2;
  const models = day ? dayModelsLine(report, day.day) : null;
  return (
    <View style={s.chart}>
      <View style={s.plot}>
        {bars(report, CHART).map((bar, index) => (
          <Press key={bar.day} soft feel="pick" style={[s.slot, { paddingHorizontal: gap }]} label={`${dayLabel(bar.day)}, ${money(report.days[index].cost)}`} selected={bar.day === picked} onPress={() => setPicked(picked === bar.day ? null : bar.day)}>
            <GrowBar id={`spend:${report.days.length}:${bar.day}`} height={bar.height} color={bar.day === lit ? t.accent : rest} />
          </Press>
        ))}
      </View>
      <View style={s.axis}>
        <Text style={[s.axisText, s.grow]}>{day ? `${dayLabel(day.day)}: ${money(day.cost)}` : dayLabel(report.days[0].day)}</Text>
        {!day && most && top > 0 ? <Text style={s.axisText}>{`Most: ${money(top)} on ${dayLabel(most.day)}`}</Text> : null}
      </View>
      {models ? <Text style={s.axisText}>{models}</Text> : null}
    </View>
  );
}

function Cut<T>({ head, cut, row }: { head: string; cut: SpendCut<T>; row: (item: T) => React.ReactElement }) {
  const [all, setAll] = useState(false);
  if (!cut.rows.length) return null;
  const count = countOf(cut);
  const more = count > shown(cut, false).length;
  return (
    <>
      <SectionHead inset title={head} note={more ? (all ? 'Show less' : `See all ${count}`) : undefined} onPress={more ? () => setAll(!all) : undefined} />
      <Card>
        {shown(cut, all).map(row)}
        {all && cut.others ? <Row key="others" title={`${cut.others.keys} more`} text={money(cut.others.cost)} /> : null}
      </Card>
    </>
  );
}

function costText(cost: number, unpriced: boolean): string {
  return unpriced && !cost ? 'No price' : money(cost);
}

function Report({ report, period }: { report: SpendReport; period: SpendPeriod }) {
  const t = useTheme();
  const s = useStyles(styles);
  const { device } = useHere();
  if (isEmpty(report)) return <Trouble text="Nothing was spent in this time." />;
  const { totals } = report;
  const days = activeDays(report);
  const daily = days > 1 && totals.cost ? `About ${money(totals.cost / days)} a day` : null;
  const missing = unpricedNote(report);
  return (
    <>
      <View style={s.total}>
        <Count id={`spend:${device.id}:${period}`} value={totals.cost} format={money} style={s.sum} />
        {daily ? <Text style={s.muted}>{daily}</Text> : null}
      </View>
      <Chart report={report} />
      <Cut
        head="Where it went"
        cut={report.agents}
        row={item => <Row key={item.id} lead={<ProviderMark kind={item.kind} size={MARK} style={[mono(16, 700, MARK), { color: t.text }]} />} title={item.name} text={[costText(item.cost, item.unpriced), item.deleted ? 'removed' : ''].filter(Boolean).join(', ')} label={`${item.name}, ${title(item.kind as AgentKind)}, ${costText(item.cost, item.unpriced)}`} />}
      />
      <Cut head="By model" cut={report.models} row={item => <Row key={item.model} title={modelName(item.model)} text={`${costText(item.cost, item.unpriced)}, ${tokenText(tokenTotal(item.tokens))} tokens`} />} />
      <Note text={[missing, `${tokenText(tokenTotal(totals.tokens))} tokens in all, at the prices of the API.`].filter(Boolean).join(' ')} />
    </>
  );
}

export function Spending() {
  const { spend } = useHere();
  const { period, status, report } = useStore(spend.store);
  useEffect(() => {
    spend.open();
    return () => spend.close();
  }, [spend]);
  if (!spend.capable() && !report) {
    return (
      <PageScroll title="Spending">
        <Trouble text="Update Octo on your computer to see this here." />
      </PageScroll>
    );
  }
  return (
    <PageScroll title="Spending">
      <Choices items={PERIODS.map(item => ({ value: item.key, text: item.text }))} value={period} label="How long" onPick={value => spend.pick(value)} />
      {status === 'error' ? <Trouble text="Your computer did not answer." retry={() => spend.retry()} /> : report ? <Report key={period} report={report} period={period} /> : <Bones />}
    </PageScroll>
  );
}
