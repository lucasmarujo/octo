import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition, ZoomOut } from 'react-native-reanimated';

import { FAST_MS, SPRINGS } from '../theme/motion';
import { useReduced } from '../theme/ThemeContext';

type Props = {
  delay?: number;
  shrink?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

const LIST_MS = SPRINGS.list.duration as number;
const LIST_DAMPING = SPRINGS.list.dampingRatio as number;
const FROM = 10;

export const slide = LinearTransition.springify().duration(LIST_MS).dampingRatio(LIST_DAMPING);
const rise = (delay: number) => FadeInDown.duration(LIST_MS).delay(delay).withInitialValues({ opacity: 0, transform: [{ translateY: FROM }] });
const leave = FadeOut.duration(FAST_MS);
const shrinkAway = ZoomOut.duration(FAST_MS);

export function Appear({ delay = 0, shrink = false, style, children }: Props) {
  const reduced = useReduced();
  if (reduced) return <View style={style}>{children}</View>;
  return (
    <Animated.View style={style} entering={rise(delay)} exiting={shrink ? shrinkAway : leave} layout={slide}>
      {children}
    </Animated.View>
  );
}
