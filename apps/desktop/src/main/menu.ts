import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { loginItemsSupported, opensAtLogin, setOpensAtLogin } from './login.ts';
import { checkForUpdates } from './updater.ts';
import { store } from './store.ts';
import { mainWindow, reveal, showServer, showSetup } from './window.ts';

const repository = 'https://github.com/minocorp/opencompany';

function history(direction: 'back' | 'forward') {
  const history = mainWindow()?.webContents.navigationHistory;
  if (direction === 'back' && history?.canGoBack()) history.goBack();
  if (direction === 'forward' && history?.canGoForward()) history.goForward();
}

const appItems = (): MenuItemConstructorOptions[] => [
  { label: 'Check for Updates…', click: () => void checkForUpdates() },
  { label: 'Change Server…', click: () => (reveal(), showSetup()) },
  ...(loginItemsSupported
    ? [
        {
          label: 'Open at Login',
          type: 'checkbox' as const,
          checked: opensAtLogin(),
          click: (item: Electron.MenuItem) => setOpensAtLogin(item.checked),
        },
      ]
    : []),
];

export function buildMenu() {
  const mac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            role: 'appMenu' as const,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              ...appItems(),
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : [
          {
            label: 'File',
            submenu: [
              ...appItems(),
              {
                label: 'Keep Running in Tray When Closed',
                type: 'checkbox' as const,
                checked: store.get().closeToTray,
                click: (item: Electron.MenuItem) => store.set({ closeToTray: item.checked }),
              },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }]),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => history('back') },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => history('forward') },
        { type: 'separator' },
        { label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: () => showServer('/') },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'opencompany on GitHub', click: () => void shell.openExternal(repository) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
