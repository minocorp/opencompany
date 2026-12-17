import { cn } from '@opencompany/ui/lib/utils';

/** The floating panel shared by dropdown and context menus. */
export const menuPopup =
  'max-h-(--available-height) max-w-(--available-width) min-w-[max(var(--anchor-width),--spacing(48))] origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-popover duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95';

/** A 28px menu row. Highlight is the focus indicator, so the outline is hidden. */
export const menuItem =
  "group/menu-item relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive";

/** A checkbox or radio row, with room on the right for its check. */
export const menuCheckItem = cn(menuItem, 'pr-8');

export const menuCheckIndicator =
  'pointer-events-none absolute right-2 flex items-center justify-center';

export const menuLabel = 'px-1.5 py-1 text-xs font-medium text-muted-foreground data-inset:pl-7';

export const menuSeparator = 'my-1 h-px';

export const menuShortcut =
  'ml-auto text-xs tracking-widest text-muted-foreground group-focus/menu-item:text-accent-foreground';
