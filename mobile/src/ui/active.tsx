import { createContext, useContext } from 'react';

import { useReduced } from '../theme/ThemeContext';

export const ActiveContext = createContext<boolean>(true);

export function useActive(): boolean {
  return useContext(ActiveContext);
}

export function useMoving(): boolean {
  const reduced = useReduced();
  return useContext(ActiveContext) && !reduced;
}
