import { useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@opencompany/ui/components/dialog';
import { Kbd } from '@opencompany/ui/components/kbd';
import { isTypingTarget, modifierKey } from '@/shared/lib';
import { setShortcutsOpen, useShortcutsOpen } from '../model/open.ts';

const modifier = modifierKey.trim();

const sections: { title: string; shortcuts: [string, string[]][] }[] = [
  {
    title: 'General',
    shortcuts: [
      ['Command menu', [modifier, 'K']],
      ['New issue', ['C']],
      ['Show or hide the sidebar', [modifier, 'B']],
      ['Keyboard shortcuts', ['?']],
    ],
  },
  {
    title: 'Messages',
    shortcuts: [
      ['Send', ['Enter']],
      ['New line', ['Shift', 'Enter']],
      ['Edit your last message', ['↑']],
      ['Cancel editing or close thread', ['Esc']],
      ['Delete without confirming', ['Shift', 'Hover']],
    ],
  },
  {
    title: 'Issues',
    shortcuts: [
      ['Move down / up', ['J', 'K']],
      ['Select', ['X']],
      ['Select a range', ['Shift', 'X']],
      ['Change status', ['S']],
      ['Change priority', ['P']],
      ['Change assignee', ['A']],
      ['Clear selection', ['Esc']],
      ['Comment', [modifier, 'Enter']],
    ],
  },
  {
    title: 'Calls',
    shortcuts: [
      ['Mute or unmute', [modifier, 'Shift', 'M']],
      ['Answer a call', [modifier, 'Enter']],
      ['Decline a call', ['Esc']],
      ['Minimize the call', ['Esc']],
    ],
  },
  {
    title: 'Writing',
    shortcuts: [
      ['Bold', [modifier, 'B']],
      ['Italic', [modifier, 'I']],
      ['Strikethrough', [modifier, 'Shift', 'S']],
      ['Inline code', [modifier, 'E']],
      ['Undo', [modifier, 'Z']],
      ['Redo', [modifier, 'Shift', 'Z']],
      ['Mention or link', ['@']],
      ['Insert a block (pages)', ['/']],
    ],
  },
];

export function ShortcutsHost() {
  const open = useShortcutsOpen();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      event.preventDefault();
      setShortcutsOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setShortcutsOpen}>
      <DialogContent className="sm:max-w-2xl">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {sections.map((section) => (
            <section key={section.title} className="grid content-start gap-2">
              <h3 className="text-sm font-medium">{section.title}</h3>
              <dl className="grid gap-1.5">
                {section.shortcuts.map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-4 text-sm">
                    <dt>{label}</dt>
                    <dd className="flex shrink-0 gap-1">
                      {keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
