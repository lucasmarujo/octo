import type { Device } from '../core/devices';

export function hereOf(list: Device[], chosen: string | null): Device | null {
  return list.find(device => device.id === chosen) || list[0] || null;
}
