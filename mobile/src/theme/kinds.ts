import type { AgentKind } from '../core/protocol';
import type { Theme } from './tokens';

export function kindColor(t: Theme, kind: AgentKind | string): string {
  return t.kind[kind as AgentKind] || t.kind.other;
}
