import { NativeModule, requireOptionalNativeModule } from 'expo';

export type ActivityPhase = 'working' | 'waiting' | 'done' | 'stale';

export type RunningActivity = {
  id: string;
  device: string;
  agent: number;
  phase: ActivityPhase;
  since: number;
  until?: number;
};

declare class OctoActivityModule extends NativeModule<{}> {
  enabled(): boolean;
  list(): RunningActivity[];
  start(device: string, agent: number, phase: ActivityPhase, since: number, until: number | null): string | null;
  update(id: string, phase: ActivityPhase, since: number, until: number | null): Promise<void>;
  end(id: string, phase: ActivityPhase, since: number, until: number | null, linger: boolean): Promise<void>;
}

export type LiveActivityModule = Pick<OctoActivityModule, 'enabled' | 'list' | 'start' | 'update' | 'end'>;

export default requireOptionalNativeModule<OctoActivityModule>('OctoActivity');
