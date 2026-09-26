import type { DestinationEpoch, RevisionEvent } from './contracts';

export function routeRevision(
  event: RevisionEvent,
  epoch: DestinationEpoch,
  selected: boolean,
): string | null {
  if (event.kind === 'video') return selected ? epoch.connectionId : null;
  return event.sequence > epoch.startsAfter ? epoch.connectionId : null;
}
