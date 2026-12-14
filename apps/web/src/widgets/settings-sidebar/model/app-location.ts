import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

let appLocation: string | null = null;

export function isSettingsPath(pathname: string) {
  return /^\/[^/]+\/settings(\/|$)/.test(pathname);
}

export function useRememberAppLocation() {
  const location = useLocation();
  useEffect(() => {
    if (!isSettingsPath(location.pathname)) appLocation = location.href;
  }, [location.pathname, location.href]);
}

export function lastAppLocation(workspaceSlug: string) {
  return appLocation?.startsWith(`/${workspaceSlug}`) ? appLocation : `/${workspaceSlug}`;
}
