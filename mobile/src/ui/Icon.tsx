import type React from 'react';
import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import Animated, { interpolate, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { ICON_MS } from '../theme/motion';

type Shape =
  | { tag: 'path'; d: string }
  | { tag: 'circle'; cx: number; cy: number; r: number }
  | { tag: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { tag: 'rect'; x: number; y: number; width: number; height: number; rx: number };

const SHAPES = {
  back: [{ tag: 'path', d: 'M15 5l-7 7 7 7' }],
  settings: [{ tag: 'path', d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }, { tag: 'circle', cx: 12, cy: 12, r: 3 }],
  menu: [{ tag: 'path', d: 'M4 6h16' }, { tag: 'path', d: 'M4 12h16' }, { tag: 'path', d: 'M4 18h10' }],
  send: [{ tag: 'path', d: 'M12 19V5' }, { tag: 'path', d: 'M6 11l6-6 6 6' }],
  close: [{ tag: 'path', d: 'M6 6l12 12' }, { tag: 'path', d: 'M18 6L6 18' }],
  chevron: [{ tag: 'path', d: 'M6 9l6 6 6-6' }],
  list: [{ tag: 'path', d: 'M3 5h.01' }, { tag: 'path', d: 'M3 12h.01' }, { tag: 'path', d: 'M3 19h.01' }, { tag: 'path', d: 'M8 5h13' }, { tag: 'path', d: 'M8 12h13' }, { tag: 'path', d: 'M8 19h13' }],
  board: [{ tag: 'path', d: 'M5 3v14' }, { tag: 'path', d: 'M12 3v8' }, { tag: 'path', d: 'M19 3v18' }],
  folder: [{ tag: 'path', d: 'M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
  up: [{ tag: 'path', d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }, { tag: 'path', d: 'M12 10v6' }, { tag: 'path', d: 'm9 13 3-3 3 3' }],
  branch: [{ tag: 'circle', cx: 18, cy: 6, r: 3 }, { tag: 'line', x1: 6, y1: 3, x2: 6, y2: 15 }, { tag: 'circle', cx: 6, cy: 18, r: 3 }, { tag: 'path', d: 'M18 9a9 9 0 0 1-9 9' }],
  bolt: [{ tag: 'path', d: 'M13 3L5 14h6l-1 7 8-11h-6z' }],
  plus: [{ tag: 'path', d: 'M12 5v14' }, { tag: 'path', d: 'M5 12h14' }],
  pencil: [{ tag: 'path', d: 'M4 20l1-4L16 5l3 3L8 19z' }, { tag: 'path', d: 'M14 7l3 3' }],
  diff: [{ tag: 'path', d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z' }, { tag: 'path', d: 'M9 10h6' }, { tag: 'path', d: 'M12 13V7' }, { tag: 'path', d: 'M9 17h6' }],
  merge: [{ tag: 'circle', cx: 18, cy: 18, r: 3 }, { tag: 'circle', cx: 6, cy: 6, r: 3 }, { tag: 'path', d: 'M6 21V9a9 9 0 0 0 9 9' }],
  recover: [{ tag: 'path', d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }, { tag: 'path', d: 'M21 3v5h-5' }, { tag: 'path', d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }, { tag: 'path', d: 'M8 16H3v5' }],
  stop: [{ tag: 'path', d: 'M7 7h10v10H7z' }],
  trash: [{ tag: 'path', d: 'M3 6h18' }, { tag: 'path', d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }, { tag: 'path', d: 'M19 8v12c0 1-1 2-2 2H7c-1 0-2-1-2-2V8' }, { tag: 'line', x1: 10, y1: 11, x2: 10, y2: 17 }, { tag: 'line', x1: 14, y1: 11, x2: 14, y2: 17 }],
  search: [{ tag: 'path', d: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14' }, { tag: 'path', d: 'M16 16l4 4' }],
  copy: [{ tag: 'path', d: 'M9 9h11v11H9z' }, { tag: 'path', d: 'M5 15H4V4h11v1' }],
  check: [{ tag: 'path', d: 'M5 12.5l4.5 4.5L19 7.5' }],
  attach: [{ tag: 'path', d: 'M6 7.90909V16C6 19.3137 8.68629 22 12 22V22C15.3137 22 18 19.3137 18 16V6C18 3.79086 16.2091 2 14 2V2C11.7909 2 10 3.79086 10 6V15.1818C10 16.2864 10.8954 17.1818 12 17.1818V17.1818C13.1046 17.1818 14 16.2864 14 15.1818V8' }],
  photo: [{ tag: 'path', d: 'M4 5h16v14H4z' }, { tag: 'path', d: 'M4 16l5-5 4 4 2-2 5 5' }],
  camera: [{ tag: 'path', d: 'M4 8h3l2-3h6l2 3h3v11H4z' }, { tag: 'path', d: 'M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7' }],
  file: [{ tag: 'path', d: 'M7 3h7l4 4v14H7z' }, { tag: 'path', d: 'M14 3v4h4' }],
  offline: [{ tag: 'path', d: 'M12 20h.01' }, { tag: 'path', d: 'M8.5 16.429a5 5 0 0 1 7 0' }, { tag: 'path', d: 'M5 12.859a10 10 0 0 1 5.17-2.69' }, { tag: 'path', d: 'M19 12.859a10 10 0 0 0-2.007-1.523' }, { tag: 'path', d: 'M2 8.82a15 15 0 0 1 4.177-2.643' }, { tag: 'path', d: 'M22 8.82a15 15 0 0 0-11.288-3.764' }, { tag: 'path', d: 'm2 2 20 20' }],
  next: [{ tag: 'path', d: 'M9 5l7 7-7 7' }],
  dots: [{ tag: 'path', d: 'M5 12h.01' }, { tag: 'path', d: 'M12 12h.01' }, { tag: 'path', d: 'M19 12h.01' }],
  square: [{ tag: 'path', d: 'M8 8h8v8H8z' }],
  terminal: [{ tag: 'path', d: 'M5 7l5 5-5 5' }, { tag: 'path', d: 'M12 17h7' }],
  bell: [{ tag: 'path', d: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z' }, { tag: 'path', d: 'M10 21h4' }],
  octo: [{ tag: 'path', d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16' }],
  bot: [{ tag: 'path', d: 'M7 8h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3' }, { tag: 'path', d: 'M12 8V4' }, { tag: 'path', d: 'M9 13v1' }, { tag: 'path', d: 'M15 13v1' }],
  person: [{ tag: 'path', d: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8' }, { tag: 'path', d: 'M4 20c1-4 4-5.5 8-5.5s7 1.5 8 5.5' }],
  computer: [{ tag: 'path', d: 'M4 5h16v11H4z' }, { tag: 'path', d: 'M9 20h6' }, { tag: 'path', d: 'M12 16v4' }],
  phone: [{ tag: 'rect', x: 7, y: 3, width: 10, height: 18, rx: 2 }, { tag: 'path', d: 'M11 18h2' }],
  clock: [{ tag: 'path', d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16' }, { tag: 'path', d: 'M12 8v4l3 2' }],
  spark: [{ tag: 'path', d: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z' }],
  go: [{ tag: 'path', d: 'M5 12h14' }, { tag: 'path', d: 'M13 6l6 6-6 6' }],
  sliders: [{ tag: 'path', d: 'M4 8h9' }, { tag: 'path', d: 'M17 8h3' }, { tag: 'path', d: 'M4 16h3' }, { tag: 'path', d: 'M11 16h9' }, { tag: 'path', d: 'M15 6v4' }, { tag: 'path', d: 'M9 14v4' }],
  pi: [{ tag: 'path', d: 'M5 7h14' }, { tag: 'path', d: 'M9 7v11' }, { tag: 'path', d: 'M15.5 7v8a3 3 0 0 0 3 3' }],
  star: [{ tag: 'path', d: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z' }],
  eye: [{ tag: 'path', d: 'M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6' }, { tag: 'path', d: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5' }],
  shield: [{ tag: 'path', d: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z' }, { tag: 'path', d: 'M9 12l2 2 4-4' }],
  scan: [{ tag: 'path', d: 'M4 9V4h5' }, { tag: 'path', d: 'M15 4h5v5' }, { tag: 'path', d: 'M20 15v5h-5' }, { tag: 'path', d: 'M9 20H4v-5' }, { tag: 'path', d: 'M8 12h8' }],
  gauge: [{ tag: 'path', d: 'M4 17a8.5 8.5 0 1 1 16 0' }, { tag: 'path', d: 'M12 14l4-4' }],
  money: [{ tag: 'path', d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16' }, { tag: 'path', d: 'M14.5 9.5c-.5-1-1.5-1.3-2.5-1.3-1.4 0-2.5.7-2.5 1.9 0 2.6 5 1.2 5 3.8 0 1.2-1.1 1.9-2.5 1.9-1.1 0-2.1-.4-2.6-1.4' }, { tag: 'path', d: 'M12 7v10' }],
  plug: [{ tag: 'path', d: 'M9 3v5' }, { tag: 'path', d: 'M15 3v5' }, { tag: 'path', d: 'M6 8h12v3a6 6 0 0 1-12 0z' }, { tag: 'path', d: 'M12 17v4' }],
  sun: [{ tag: 'path', d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8' }, { tag: 'path', d: 'M12 2v2' }, { tag: 'path', d: 'M12 20v2' }, { tag: 'path', d: 'M2 12h2' }, { tag: 'path', d: 'M20 12h2' }, { tag: 'path', d: 'M5 5l1.5 1.5' }, { tag: 'path', d: 'M17.5 17.5L19 19' }, { tag: 'path', d: 'M19 5l-1.5 1.5' }, { tag: 'path', d: 'M6.5 17.5L5 19' }],
} satisfies Record<string, readonly Shape[]>;

type Motion = {
  at: number[];
  x?: number[];
  y?: number[];
  rotate?: number[];
  scale?: number[];
};

export const MOTIONS: Partial<Record<keyof typeof SHAPES, Motion>> = {
  back: { at: [0, 0.4, 1], x: [0, -2, 0] },
  settings: { at: [0, 1], rotate: [0, 180] },
  menu: { at: [0, 0.5, 1], scale: [1, 0.88, 1] },
  send: { at: [0, 0.5, 1], y: [0, -3, 0] },
  close: { at: [0, 1], rotate: [0, 90] },
  chevron: { at: [0, 0.4, 1], y: [0, 2, 0] },
  next: { at: [0, 0.4, 1], x: [0, 2, 0] },
  go: { at: [0, 0.4, 1], x: [0, 2, 0] },
  bell: { at: [0, 0.33, 0.66, 1], rotate: [0, -10, 10, 0] },
  sliders: { at: [0, 0.5, 1], scale: [1, 1.1, 1] },
  up: { at: [0, 0.4, 1], y: [0, -2, 0] },
  branch: { at: [0, 0.5, 1], scale: [1, 1.15, 1] },
  bolt: { at: [0, 0.3, 1], rotate: [0, -8, 0], scale: [1, 1.2, 1] },
  plus: { at: [0, 1], rotate: [0, 180] },
  pencil: { at: [0, 0.33, 0.66, 1], x: [0, -1, 1.5, 0], y: [0, 1.5, -1, 0], rotate: [0, 0.5, -0.5, 0] },
  merge: { at: [0, 0.5, 1], scale: [1, 1.15, 1] },
  recover: { at: [0, 1], rotate: [0, 360] },
  trash: { at: [0, 0.33, 0.66, 1], rotate: [0, -8, 8, 0] },
  search: { at: [0, 0.33, 0.66, 1], x: [0, 0, -3, 0], y: [0, -4, 0, 0] },
  copy: { at: [0, 0.5, 1], scale: [1, 1.12, 1] },
  check: { at: [0, 0.25, 1], scale: [0.5, 1.1, 1] },
  attach: { at: [0, 0.33, 0.66, 1], rotate: [0, -14, 10, 0] },
  file: { at: [0, 0.5, 1], scale: [1, 1.1, 1] },
};

export const ICON_NAMES = Object.keys(SHAPES) as IconName[];

export type IconName = keyof typeof SHAPES;

type Props = {
  name: IconName;
  size: number;
  color: string;
  stroke?: number;
};

const VIEW_BOX = '0 0 24 24';
const DEFAULT_STROKE = 2;
const VIEW_UNITS = 24;
const FILLED: IconName[] = ['square'];

export const PulseContext = createContext<SharedValue<number> | null>(null);

export function playPulse(pulse: SharedValue<number>, reduced: boolean): void {
  if (reduced) return;
  pulse.value = 0;
  pulse.value = withTiming(1, { duration: ICON_MS });
}

function Moving({ motion, pulse, size, children }: { motion: Motion; pulse: SharedValue<number>; size: number; children: React.ReactNode }) {
  const unit = size / VIEW_UNITS;
  const style = useAnimatedStyle(() => {
    const at = pulse.value;
    return {
      transform: [
        { translateX: motion.x ? interpolate(at, motion.at, motion.x) * unit : 0 },
        { translateY: motion.y ? interpolate(at, motion.at, motion.y) * unit : 0 },
        { rotate: `${motion.rotate ? interpolate(at, motion.at, motion.rotate) : 0}deg` },
        { scale: motion.scale ? interpolate(at, motion.at, motion.scale) : 1 },
      ],
    };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function Icon({ name, size, color, stroke = DEFAULT_STROKE }: Props) {
  const pulse = useContext(PulseContext);
  const motion = MOTIONS[name];
  const line = { stroke: color, strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const drawing = (
    <Svg width={size} height={size} viewBox={VIEW_BOX} fill={FILLED.includes(name) ? color : 'none'}>
      {SHAPES[name].map((shape: Shape, index) => {
        switch (shape.tag) {
          case 'path':
            return <Path key={index} d={shape.d} {...line} />;
          case 'circle':
            return <Circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} {...line} />;
          case 'line':
            return <Line key={index} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} {...line} />;
          case 'rect':
            return <Rect key={index} x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} {...line} />;
        }
      })}
    </Svg>
  );
  if (!pulse || !motion) return drawing;
  return (
    <Moving motion={motion} pulse={pulse} size={size}>
      {drawing}
    </Moving>
  );
}
