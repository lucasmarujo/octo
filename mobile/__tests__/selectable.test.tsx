import type { ReactElement } from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { Platform, StyleSheet, Text, TextInput } from 'react-native';

import { Selectable } from '../src/ui/Selectable';

declare const __dirname: string;

const { readFileSync } = jest.requireActual<{ readFileSync(path: string, encoding: 'utf8'): string }>('fs');
const { join } = jest.requireActual<{ join(...segments: string[]): string }>('path');

type Shown = ReactElement<{ editable?: boolean; multiline?: boolean; scrollEnabled?: boolean; selectable?: boolean; style?: unknown; children?: ReactElement<{ children?: unknown }> | string }>;

const STYLE = { fontSize: 15, color: '#ffffff' };
const show = () => Selectable({ style: STYLE, children: 'pick a part of this reply' }) as Shown;

describe('the text of a chat message', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is a read-only text view on iOS, so a long press selects from one point to another', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const shown = show();
    expect(shown.type).toBe(TextInput);
    expect(shown.props).toMatchObject({ editable: false, multiline: true, scrollEnabled: false });
    expect(StyleSheet.flatten(shown.props.style as StyleProp<TextStyle>)).toEqual({ ...STYLE, paddingTop: 0 });
    const inner = shown.props.children as ReactElement<{ children?: unknown }>;
    expect(inner.type).toBe(Text);
    expect(inner.props.children).toBe('pick a part of this reply');
  });

  it('stays selectable text on Android, which already selects a range', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const shown = show();
    expect(shown.type).toBe(Text);
    expect(shown.props).toMatchObject({ selectable: true, style: STYLE, children: 'pick a part of this reply' });
  });

  it('carries the agent reply, its code blocks and the user message in the chat', () => {
    const said = readFileSync(join(__dirname, '../src/screens/agent/Said.tsx'), 'utf8');
    const talk = readFileSync(join(__dirname, '../src/screens/agent/Talk.tsx'), 'utf8');
    for (const source of [said, talk]) expect(source).not.toMatch(/<Text[^>]*selectable/);
    expect(said).toContain('<Selectable ');
    expect(talk).toContain('<Selectable ');
  });
});
