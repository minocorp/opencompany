import { useQuery } from '@tanstack/react-query';
import { teamsQuery } from '../api/issues.ts';

export function useTeam(workspaceId: string, key: string) {
  const teams = useQuery(teamsQuery(workspaceId));
  return { team: teams.data?.find((team) => team.key === key), isPending: teams.isPending };
}
