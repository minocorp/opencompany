import { useQuery } from '@tanstack/react-query';
import { teamsQuery } from '../api/issues.ts';

/** The team with this key, and the teams query it came from. */
export function useTeam(workspaceId: string, key: string) {
  const query = useQuery(teamsQuery(workspaceId));
  return { team: query.data?.find((team) => team.key === key), query };
}
