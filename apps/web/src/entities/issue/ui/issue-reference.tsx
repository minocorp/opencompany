import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { teamsQuery } from '../api/issues.ts';
import { teamKeyOf } from '../lib/identifier.ts';

export function IssueReference({
  workspace,
  identifier,
}: {
  workspace: { id: string; slug: string };
  identifier: string;
}) {
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const key = teamKeyOf(identifier);
  if (!teams.some((team) => team.key === key)) return identifier;
  return (
    <Link
      to="/$workspace/issue/$identifier"
      params={{ workspace: workspace.slug, identifier }}
      className="font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
    >
      {identifier}
    </Link>
  );
}
