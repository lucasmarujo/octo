import { useEffect, useRef, useState } from 'react';
import { SvgXml } from 'react-native-svg';

import type { MascotBot, MascotMood, Playback } from '../core/mascot';
import { mascotSvg, playMascot } from '../core/mascot';
import { useMoving } from './active';

type Props = {
  bot: MascotBot;
  mood: MascotMood;
  size: number;
};

const LIVELY: MascotMood[] = ['working', 'waiting'];
const BIG = 72;

export function Mascot({ bot, mood, size }: Props) {
  const moving = useMoving() && (size >= BIG || LIVELY.includes(mood));
  const [xml, setXml] = useState(() => mascotSvg(bot, mood, size));
  const playback = useRef<Playback | null>(null);
  const latest = useRef(mood);
  latest.current = mood;

  useEffect(() => {
    if (!moving) {
      setXml(mascotSvg(bot, latest.current, size));
      return undefined;
    }
    const started = playMascot(bot, latest.current, size, setXml);
    playback.current = started;
    return () => {
      started.stop();
      playback.current = null;
    };
  }, [bot.id, bot.avatarSeed, bot.avatarColor, size, moving]);

  useEffect(() => {
    if (moving) playback.current?.setMood(mood);
    else setXml(mascotSvg(bot, mood, size));
  }, [mood]);

  return <SvgXml xml={xml} width={size} height={size} />;
}
