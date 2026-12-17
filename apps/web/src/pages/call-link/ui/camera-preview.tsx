import { createLocalVideoTrack } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';

/** Your own camera, mirrored, before you join. */
export function CameraPreview({ deviceId }: { deviceId: string | undefined }) {
  const video = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let stopped = false;
    let stop = () => {};
    createLocalVideoTrack(deviceId ? { deviceId } : {}).then(
      (track) => {
        if (stopped) return track.stop();
        if (video.current) track.attach(video.current);
        stop = () => track.stop();
      },
      () => setBlocked(true),
    );
    return () => {
      stopped = true;
      stop();
    };
  }, [deviceId]);

  if (blocked)
    return (
      <p className="px-6 text-center text-sm text-muted-foreground">
        Allow camera access in your browser to see yourself
      </p>
    );
  return <video ref={video} muted playsInline className="size-full -scale-x-100 object-cover" />;
}
