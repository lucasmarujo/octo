import type { Entry } from '../core/nav';

export type Layer = Entry & {
  leaving: boolean;
};

export function layered(previous: Layer[], pages: Entry[]): Layer[] {
  const open = new Set(pages.map(page => page.key));
  const known = new Set(previous.map(layer => layer.key));
  const kept = previous.map(layer => (open.has(layer.key) === !layer.leaving ? layer : { ...layer, leaving: !open.has(layer.key) }));
  const added = pages.filter(page => !known.has(page.key)).map(page => ({ ...page, leaving: false }));
  if (!added.length && kept.every((layer, index) => layer === previous[index])) return previous;
  return [...kept, ...added];
}

export function without(layers: Layer[], key: number): Layer[] {
  return layers.some(layer => layer.key === key) ? layers.filter(layer => layer.key !== key) : layers;
}

export function depthOf(layers: Layer[], key: number): number {
  const open = layers.filter(layer => !layer.leaving);
  const at = open.findIndex(layer => layer.key === key);
  return at < 0 ? 0 : open.length - 1 - at;
}
