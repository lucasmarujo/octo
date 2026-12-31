import { storage } from './dom.js';

export const LOOK_KEY = 'octo.canvas';
export const SPACE_GLASS = 'glass';
export const SPACE_SOLID = 'solid';
export const BACK_LIQUID = 'liquid';
export const BACK_DOTS = 'dots';

export const LOOK_CHOICES = { space: [SPACE_GLASS, SPACE_SOLID], back: [BACK_LIQUID, BACK_DOTS] };
export const LOOK_RANGES = {
  lens: { min: 0, max: 2, step: 0.1 },
  force: { min: 0.1, max: 1.5, step: 0.05 },
  pace: { min: 0, max: 3, step: 0.1 },
  flow: { min: 0.2, max: 3, step: 0.1 },
  turn: { min: 0.2, max: 3, step: 0.1 },
  letter: { min: 10, max: 18, step: 1 },
  glow: { min: 0, max: 0.7, step: 0.05 },
};
export const DEFAULT_LOOK = Object.freeze({ space: SPACE_GLASS, lens: 1, back: BACK_LIQUID, force: 0.55, pace: 1, flow: 1, turn: 1, letter: 13, glow: 0.3 });

export function lookFrom(saved) {
  const known = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const look = { ...DEFAULT_LOOK };
  for (const [name, choices] of Object.entries(LOOK_CHOICES)) if (choices.includes(known[name])) look[name] = known[name];
  for (const [name, { min, max }] of Object.entries(LOOK_RANGES)) if (Number.isFinite(known[name])) look[name] = Math.min(max, Math.max(min, known[name]));
  return look;
}

let current = null;

export function canvasLook() {
  current = current || lookFrom(storage.json(LOOK_KEY, null));
  return current;
}

export function changeLook(change) {
  current = lookFrom({ ...canvasLook(), ...change });
  const same = Object.keys(DEFAULT_LOOK).every((name) => current[name] === DEFAULT_LOOK[name]);
  storage.set(LOOK_KEY, same ? null : JSON.stringify(current));
  return current;
}
