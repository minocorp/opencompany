import { useState, type ReactElement } from 'react';
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from '@opencompany/ui/components/emoji-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@opencompany/ui/components/popover';

export function EmojiPopover({
  trigger,
  onPick,
  align = 'end',
}: {
  trigger: ReactElement<Record<string, unknown>>;
  onPick: (emoji: string) => void;
  align?: 'start' | 'center' | 'end';
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align={align} className="w-fit p-0">
        <EmojiPicker
          className="h-80"
          emojibaseUrl="/emojibase"
          onEmojiSelect={({ emoji }) => {
            onPick(emoji);
            setOpen(false);
          }}
        >
          <EmojiPickerSearch />
          <EmojiPickerContent />
          <EmojiPickerFooter />
        </EmojiPicker>
      </PopoverContent>
    </Popover>
  );
}
