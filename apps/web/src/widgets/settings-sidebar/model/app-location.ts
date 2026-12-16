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

export function inWorkspace(href: string, workspaceSlug: string) {
  const home = `/${workspaceSlug}`;
  return href.startsWith(home) && /^($|[/?#])/.test(href.slice(home.length));
}

export function lastAppLocation(workspaceSlug: string) {
  return appLocation && inWorkspace(appLocation, workspaceSlug) ? appLocation : `/${workspaceSlug}`;
}
