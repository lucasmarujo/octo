import { NativeModule, requireOptionalNativeModule } from 'expo';

export type WatchAskEvent = {
  text: string;
};

type OctoWatchEvents = {
  ask(event: WatchAskEvent): void;
};

declare class OctoWatchModule extends NativeModule<OctoWatchEvents> {
  publish(text: string): void;
  send(text: string): void;
  drain(): string[];
}

export type WatchModule = Pick<OctoWatchModule, 'publish' | 'send' | 'drain' | 'addListener'>;

export default requireOptionalNativeModule<OctoWatchModule>('OctoWatch');
