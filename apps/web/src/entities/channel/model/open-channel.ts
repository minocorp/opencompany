import { useNavigate } from '@tanstack/react-router';

type ChannelSearch = { thread?: string; message?: string };

export function useOpenChannel(workspaceSlug: string) {
  const navigate = useNavigate();
  return (channelId: string, search: ChannelSearch = {}) =>
    navigate({
      to: '/$workspace/c/$channelId',
      params: { workspace: workspaceSlug, channelId },
      search,
    });
}
