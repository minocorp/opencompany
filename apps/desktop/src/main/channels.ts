/** IPC channels between the main process and pages. */
export const channels = {
  context: 'desktop:context',
  notify: 'desktop:notify',
  badge: 'desktop:badge',
  notificationsGet: 'desktop:notifications:get',
  notificationsSet: 'desktop:notifications:set',
  navigate: 'desktop:navigate',
  away: 'desktop:away',
  awayGet: 'desktop:away:get',
  connect: 'page:connect',
  currentServer: 'page:current-server',
  retry: 'page:retry',
  changeServer: 'page:change-server',
  sources: 'page:sources',
  choose: 'page:choose',
} as const;

export type ScreenSource = { id: string; name: string; thumbnail: string; screen: boolean };

export type ScreenChoice = { id: string; audio: boolean };
