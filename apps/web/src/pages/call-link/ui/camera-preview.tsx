import { createLocalVideoTrack } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { Spinner } from '@opencompany/ui/components/spinner';

/** Your own camera, mirrored, before you join. Give it a `key` of the device to restart it. */
export function CameraPreview({ deviceId }: { deviceId: string | undefined }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'starting' | 'ready' | 'blocked'>('starting');

  useEffect(() => {
    let stopped = false;
    let stop = () => {};
    createLocalVideoTrack(deviceId ? { deviceId } : {}).then(
      (track) => {
        if (stopped) return track.stop();
        if (video.current) track.attach(video.current);
        stop = () => track.stop();
        setState('ready');
      },
      () => setState('blocked'),
    );
    return () => {
      stopped = true;
      stop();
    };
  }, [deviceId]);

  if (state === 'blocked')
    return (
      <p className="px-6 text-center text-sm text-muted-foreground">
        Allow camera access in your browser to see yourself
      </p>
    );
  return (
    <>
      <video ref={video} muted playsInline className="size-full -scale-x-100 object-cover" />
      {state === 'starting' && <Spinner className="absolute" />}
    </>
  );
}
