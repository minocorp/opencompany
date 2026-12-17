import { useEffect, useState } from 'react';
import { formatElapsed } from '@/entities/call';
import { serverNow } from '@/shared/lib';

/** How long a call has been going, ticking each second. */
export function Elapsed({ since }: { since: Date }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {formatElapsed(now - since.getTime())}
    </span>
  );
}
