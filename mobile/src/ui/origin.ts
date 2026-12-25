import type { GestureResponderEvent } from 'react-native';

import type { Origin } from '../core/nav';

export function originOf(event: GestureResponderEvent, height: number): Origin | null {
  const { pageY, locationY } = event.nativeEvent;
  if (typeof pageY !== 'number' || !Number.isFinite(pageY)) return null;
  const inside = typeof locationY === 'number' && locationY >= 0 && locationY <= height ? locationY : height / 2;
  return { y: pageY - inside, height };
}
