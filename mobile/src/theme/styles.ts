import { useTheme } from './ThemeContext';
import type { Theme } from './tokens';

type Maker<T> = (theme: Theme) => T;

const cache = new Map<Maker<unknown>, WeakMap<Theme, unknown>>();

export function useStyles<T>(make: Maker<T>): T {
  const theme = useTheme();
  let made = cache.get(make as Maker<unknown>);
  if (!made) {
    made = new WeakMap();
    cache.set(make as Maker<unknown>, made);
  }
  if (!made.has(theme)) made.set(theme, make(theme));
  return made.get(theme) as T;
}
