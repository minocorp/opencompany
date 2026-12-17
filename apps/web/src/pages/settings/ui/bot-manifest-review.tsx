import { Button } from '@opencompany/ui/components/button';
import { FieldDescription, FieldLegend, FieldSet } from '@opencompany/ui/components/field';
import type { Outputs } from '@/shared/api';

type Escalation = Outputs['bots']['get']['pendingEscalations'][number];

function describe(escalation: Escalation) {
  switch (escalation.kind) {
    case 'scope':
      return `Use ${escalation.scope}`;
    case 'subscription':
      return `Watch ${escalation.subscription.type} in ${escalation.subscription.scope.replace('_', ' ')}`;
    case 'resource':
      return `Show the app ${escalation.uri}`;
    case 'domain':
      return `Let ${escalation.uri} reach ${escalation.domain}`;
  }
}

export function PendingManifest({
  version,
  escalations,
  busy,
  onDecide,
}: {
  version: number;
  escalations: Escalation[];
  busy: boolean;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  return (
    <FieldSet className="gap-2 rounded-lg bg-warning/8 p-3">
      <FieldLegend variant="label" className="mb-0">
        Version {version} asks for more access
      </FieldLegend>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        {escalations.map((escalation) => (
          <li key={JSON.stringify(escalation)}>{describe(escalation)}</li>
        ))}
      </ul>
      <FieldDescription>
        The bot keeps running on the version you approved until you decide.
      </FieldDescription>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => onDecide('approve')}>
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onDecide('reject')}
        >
          Reject
        </Button>
      </div>
    </FieldSet>
  );
}
