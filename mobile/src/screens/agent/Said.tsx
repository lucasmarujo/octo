import React, { useEffect, useRef, useState } from 'react';
import type { TextStyle } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Table } from '../../core/chat';
import { columnWidths, pieces, spans } from '../../core/chat';
import { WORD_MS } from '../../theme/motion';
import { mix } from '../../theme/color';
import { useStyles } from '../../theme/styles';
import { useReduced, useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { mono, sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Selectable } from '../../ui/Selectable';

const TICK_MS = 45;
const LONGEST_MS = 1400;
const FADING = Math.round(WORD_MS / TICK_MS);

const styles = (t: Theme) =>
  StyleSheet.create({
    said: { gap: 12 },
    text: { ...sans(17, 400, 25), color: t.text },
    strong: sans(17, 600, 25),
    inlineCode: { ...mono(15, 400, 25), color: t.text, backgroundColor: t.surface },
    code: { borderRadius: 18, backgroundColor: t.termBg },
    codeInner: { paddingVertical: 12, paddingHorizontal: 16, minWidth: '100%' },
    codeText: { ...mono(14, 400, 22), color: t.termFg },
    table: { flexGrow: 0, overflow: 'hidden', borderRadius: 18, backgroundColor: t.surface },
    row: { flexDirection: 'row' },
    divided: { borderTopWidth: 1, borderColor: t.border },
    cell: { paddingVertical: 10, paddingHorizontal: 12 },
    cellText: { ...sans(15, 400, 20), color: t.text },
    headText: { ...sans(15, 600, 20), color: t.textMuted },
  });

type Sheet = ReturnType<typeof styles>;

export function wordsIn(text: string): number {
  return (text.match(/\S+/g) || []).length;
}

export function stepOf(words: number): number {
  return Math.max(1, Math.ceil(words / (LONGEST_MS / TICK_MS)));
}

function useArriving(text: string, arrive: boolean): number | null {
  const reduced = useReduced();
  const active = useActive();
  const moving = arrive && active && !reduced;
  const total = wordsIn(text);
  const [shown, setShown] = useState(moving ? 0 : total);
  const latest = useRef(moving);

  useEffect(() => {
    if (!latest.current) return undefined;
    if (!moving) {
      latest.current = false;
      setShown(total);
      return undefined;
    }
    const by = stepOf(total);
    const timer = setInterval(
      () =>
        setShown(current => {
          const next = current + by;
          if (next < total + FADING * by) return next;
          latest.current = false;
          clearInterval(timer);
          return total + FADING * by;
        }),
      TICK_MS,
    );
    return () => clearInterval(timer);
  }, [moving, total]);

  return latest.current && moving ? shown : null;
}

type SpansProps = {
  text: string;
  style: TextStyle;
  s: Sheet;
  shown?: number | null;
  by?: number;
};

function Spans({ text, style, s, shown = null, by = 1 }: SpansProps) {
  const t = useTheme();
  if (shown === null) {
    return (
      <Selectable style={style}>
        {spans(text).map((span, at) => (
          <Text key={at} style={span.code ? s.inlineCode : span.bold ? s.strong : null}>
            {span.text}
          </Text>
        ))}
      </Selectable>
    );
  }
  let word = 0;
  return (
    <Text style={style}>
      {spans(text).flatMap((span, at) =>
        span.text.split(/(?<=\s)(?=\S)/).map((part, index) => {
          const share = Math.max(0, Math.min(1, (shown - word) / (FADING * by)));
          word += 1;
          return (
            <Text key={`${at}.${index}`} style={[span.code ? s.inlineCode : span.bold ? s.strong : null, share < 1 ? { color: mix(t.text, Math.round(share * 100)) } : null]}>
              {part}
            </Text>
          );
        }),
      )}
    </Text>
  );
}

function Grid({ table, s }: { table: Table; s: Sheet }) {
  const widths = columnWidths(table);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.table} accessibilityLabel="table">
      <View>
        {[table.head, ...table.rows].map((cells, index) => (
          <View key={index} style={[s.row, index > 0 && s.divided]}>
            {cells.map((cell, column) => (
              <View key={column} style={[s.cell, { width: widths[column] }]}>
                <Spans text={cell} style={index === 0 ? s.headText : s.cellText} s={s} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export const Said = React.memo(function Said({ text, arrive = false }: { text: string; arrive?: boolean }) {
  const s = useStyles(styles);
  const shown = useArriving(text, arrive);
  const by = stepOf(wordsIn(text));
  let before = 0;
  return (
    <View style={s.said}>
      {pieces(text).map((piece, index) => {
        if (piece.kind === 'table') return <Grid key={index} table={piece.table} s={s} />;
        if (piece.kind === 'code') {
          return (
            <ScrollView key={index} horizontal showsHorizontalScrollIndicator={false} style={s.code} contentContainerStyle={s.codeInner}>
              <Selectable style={s.codeText}>{piece.text}</Selectable>
            </ScrollView>
          );
        }
        const from = before;
        before += wordsIn(piece.text);
        return <Spans key={index} text={piece.text} style={s.text} s={s} shown={shown === null ? null : shown - from} by={by} />;
      })}
    </View>
  );
});
