import type { Member } from '@/entities/member';

export type MentionMenuState = { items: Member[]; index: number; pick: (member: Member) => void };

type Handlers = {
  members: Member[];
  submit: () => void;
  cancel: (() => void) | undefined;
  attach: ((files: File[]) => void) | undefined;
  showMenu: (menu: MentionMenuState | null) => void;
};

export class ComposerBridge {
  private handlers: Handlers = {
    members: [],
    submit: () => {},
    cancel: undefined,
    attach: undefined,
    showMenu: () => {},
  };

  private openMenu: MentionMenuState | null = null;

  sync(handlers: Handlers) {
    this.handlers = handlers;
  }

  members() {
    return this.handlers.members;
  }

  menu() {
    return this.openMenu;
  }

  setMenu(menu: MentionMenuState | null) {
    this.openMenu = menu;
    this.handlers.showMenu(menu);
  }

  submit() {
    this.handlers.submit();
  }

  attach(files: File[]) {
    if (!this.handlers.attach || files.length === 0) return false;
    this.handlers.attach(files);
    return true;
  }

  cancel() {
    if (!this.handlers.cancel) return false;
    this.handlers.cancel();
    return true;
  }
}
