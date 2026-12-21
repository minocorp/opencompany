import type { Host } from './host.ts';
import type { Person } from './protocol.ts';

export type MentionQuery = { query: string; insert: (person: Person) => void };

export function trackMentions(host: Host) {
  let active: MentionQuery | null = null;
  return {
    update: (query: MentionQuery | null) => {
      const changed = (query?.query ?? null) !== (active?.query ?? null);
      active = query;
      if (changed) host.post({ type: 'mention', query: query?.query ?? null });
    },
    insert: (person: Person) => {
      if (!active) return false;
      active.insert(person);
      return true;
    },
  };
}
