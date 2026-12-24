import { useSyncExternalStore } from 'react';

import type { Listener } from './store';

const SECOND_MS = 1000;
const SLOW_MS = 15000;

class Ticker {
  private count = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly every: number) {}

  get = (): number => this.count;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    if (!this.timer) this.timer = setInterval(this.tick, this.every);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  };

  private tick = (): void => {
    this.count += 1;
    for (const listener of [...this.listeners]) listener();
  };
}

const seconds = new Ticker(SECOND_MS);
const slow = new Ticker(SLOW_MS);
const still = (): (() => void) => () => {};

export function useSecond(active = true): number {
  return useSyncExternalStore(active ? seconds.subscribe : still, seconds.get);
}

export function useSlow(active = true): number {
  return useSyncExternalStore(active ? slow.subscribe : still, slow.get);
}
