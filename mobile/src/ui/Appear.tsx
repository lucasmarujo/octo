import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ZoomOut } from 'react-native-reanimated';

import { FAST_MS, REDUCED_MS, SPRINGS } from '../theme/motion';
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
const calmIn = FadeIn.duration(REDUCED_MS);
const calmOut = FadeOut.duration(REDUCED_MS);
const leave = FadeOut.duration(FAST_MS);
const shrinkAway = ZoomOut.duration(FAST_MS);

export function Appear({ delay = 0, shrink = false, style, children }: Props) {
  const reduced = useReduced();
  return (
    <Animated.View style={style} entering={reduced ? calmIn : rise(delay)} exiting={reduced ? calmOut : shrink ? shrinkAway : leave} layout={reduced ? undefined : slide}>
      {children}
    </Animated.View>
  );
}
