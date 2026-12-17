import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { toast } from 'sonner';

const linkFailures: Record<string, string> = {
  google_failed: 'Connecting Google didn’t finish. Try again.',
  google_unverified: 'Google hasn’t verified the email of that account.',
  google_in_use: 'That Google account already belongs to another opencompany account.',
  google_already_connected: 'Another Google account is connected. Disconnect it first.',
};

/** Reports a failed Google link, which comes back as `?error=`, and clears it from the address. */
export function useLinkFailure(error: string | undefined) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!error) return;
    toast.error(linkFailures[error] ?? 'Could not connect Google');
    void navigate({ to: '.', search: {}, replace: true });
  }, [error, navigate]);
}
