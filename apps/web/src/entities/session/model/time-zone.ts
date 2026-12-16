import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { orpc } from '@/shared/api';
import { deviceTimeZone } from '@/shared/lib';
import { viewerQuery, type Viewer } from '../api/session.ts';

export function useTimeZoneSync(viewer: Viewer) {
  const queryClient = useQueryClient();
  const { mutate } = useMutation(
    orpc.users.updateProfile.mutationOptions({
      onSuccess: (me) => queryClient.setQueryData(viewerQuery().queryKey, me),
    }),
  );
  useEffect(() => {
    const local = deviceTimeZone();
    if (viewer.timeZoneAutomatic && local && local !== viewer.timeZone) mutate({ timeZone: local });
  }, [viewer.timeZone, viewer.timeZoneAutomatic, mutate]);
}
