import { useNavigate } from '@tanstack/react-router';

export function useOpenChannel(workspaceSlug: string) {
  const navigate = useNavigate();
  return (channelId: string) =>
    navigate({ to: '/$workspace/c/$channelId', params: { workspace: workspaceSlug, channelId } });
}
