import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/shared/api';
import { AppFrame } from './app-frame.tsx';

export function useBotHome(workspaceId: string, botId: string | null) {
  const { data: bots = [] } = useQuery({
    ...orpc.bots.list.queryOptions({ input: { workspaceId } }),
    enabled: botId !== null,
  });
  return bots.find(({ id }) => id === botId)?.home ?? null;
}

export function BotHome({
  botId,
  resourceUri,
  name,
}: {
  botId: string;
  resourceUri: string;
  name: string;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl p-4">
      <AppFrame
        botId={botId}
        resourceUri={resourceUri}
        source={{ home: true }}
        toolInput={null}
        toolResult={null}
        title={`${name} home`}
        maxHeight={2000}
      />
    </div>
  );
}
