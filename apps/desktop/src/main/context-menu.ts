import {
  app,
  clipboard,
  Menu,
  shell,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron';
import { isExternal } from './rules.ts';

/** The right-click menu Chromium leaves to the app: spelling, editing, links and images. */
export function attachContextMenu(contents: WebContents) {
  contents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];
    const separate = () => {
      if (items.length && items.at(-1)?.type !== 'separator') items.push({ type: 'separator' });
    };

    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5))
        items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) });
      items.push({
        label: 'Add to Dictionary',
        click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
      });
      separate();
    }
    if (params.linkURL && isExternal(params.linkURL)) {
      items.push(
        { label: 'Open Link in Browser', click: () => void shell.openExternal(params.linkURL) },
        { label: 'Copy Link', click: () => void clipboard.writeText(params.linkURL) },
      );
      separate();
    }
    if (params.mediaType === 'image' && params.srcURL) {
      items.push(
        { label: 'Copy Image', click: () => contents.copyImageAt(params.x, params.y) },
        { label: 'Save Image As…', click: () => contents.downloadURL(params.srcURL) },
      );
      separate();
    }
    const { editFlags } = params;
    if (params.isEditable)
      items.push(
        { role: 'cut', enabled: editFlags.canCut },
        { role: 'copy', enabled: editFlags.canCopy },
        { role: 'paste', enabled: editFlags.canPaste },
        { role: 'selectAll', enabled: editFlags.canSelectAll },
      );
    else if (params.selectionText) items.push({ role: 'copy', enabled: editFlags.canCopy });
    if (!app.isPackaged) {
      separate();
      items.push({ label: 'Inspect', click: () => contents.inspectElement(params.x, params.y) });
    }
    if (items.at(-1)?.type === 'separator') items.pop();
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}
