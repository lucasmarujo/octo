import { createContext, useContext } from 'react';

export const BAR_HEIGHT = 64;
export const BAR_GAP = 8;
export const BAR_ROOM = 24;

export const BottomContext = createContext<number>(0);

export function useBarTop(): number {
  return useContext(BottomContext) + BAR_GAP + BAR_HEIGHT;
}

export function useBarSpace(): number {
  return useBarTop() + BAR_ROOM;
}
