import React from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { Platform, StyleSheet, Text, TextInput } from 'react-native';

type Props = {
  style: StyleProp<TextStyle>;
  children: React.ReactNode;
};

const styles = StyleSheet.create({ flush: { paddingTop: 0 } });

export function Selectable({ style, children }: Props) {
  if (Platform.OS === 'ios') {
    return (
      <TextInput style={[styles.flush, style]} editable={false} multiline scrollEnabled={false}>
        <Text>{children}</Text>
      </TextInput>
    );
  }
  return (
    <Text style={style} selectable>
      {children}
    </Text>
  );
}
