import { ChevronDownIcon, SmilePlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Field, FieldLabel } from '@opencompany/ui/components/field';
import { Input } from '@opencompany/ui/components/input';
import { currentStatus } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import { EmojiPopover } from '@/shared/ui';
import { clearAfterChoices, expiryOf, type ClearAfter } from '../lib/expiry.ts';
import { useProfile } from '../model/profile.ts';

const presets: { emoji: string; text: string; clearAfter: ClearAfter }[] = [
  { emoji: '📅', text: 'In a meeting', clearAfter: '1h' },
  { emoji: '🚌', text: 'Commuting', clearAfter: '30m' },
  { emoji: '🤒', text: 'Out sick', clearAfter: 'today' },
  { emoji: '🌴', text: 'Vacationing', clearAfter: 'never' },
  { emoji: '🏡', text: 'Working remotely', clearAfter: 'today' },
];

export function StatusDialog({
  viewer,
  open,
  onOpenChange,
}: {
  viewer: Viewer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const current = currentStatus(viewer.status);
  const { update } = useProfile();
  const [emoji, setEmoji] = useState<string | null>(current?.emoji ?? null);
  const [text, setText] = useState(current?.text ?? '');
  const [clearAfter, setClearAfter] = useState<ClearAfter>(current ? 'never' : 'today');

  const save = async (status: Parameters<typeof update.mutateAsync>[0]['status']) => {
    await update.mutateAsync({ status });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save({ emoji, text: text.trim(), expiresAt: expiryOf(clearAfter) });
          }}
        >
          <DialogHeader>
            <DialogTitle>Set a status</DialogTitle>
            <DialogDescription>Let people know what you are up to.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="status-text">Status</FieldLabel>
            <div className="flex gap-2">
              <EmojiPopover
                align="start"
                onPick={setEmoji}
                trigger={
                  <Button type="button" variant="outline" size="icon" aria-label="Pick an emoji">
                    {emoji ?? <SmilePlusIcon />}
                  </Button>
                }
              />
              <Input
                id="status-text"
                value={text}
                maxLength={100}
                placeholder="What's your status?"
                onChange={(event) => setText(event.target.value)}
              />
            </div>
          </Field>
          {!emoji && !text && (
            <div className="grid gap-1">
              {presets.map((preset) => (
                <Button
                  key={preset.text}
                  type="button"
                  variant="ghost"
                  className="justify-start"
                  onClick={() => {
                    setEmoji(preset.emoji);
                    setText(preset.text);
                    setClearAfter(preset.clearAfter);
                  }}
                >
                  <span className="text-base">{preset.emoji}</span> {preset.text}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {clearAfterChoices.find(({ value }) => value === preset.clearAfter)?.label}
                  </span>
                </Button>
              ))}
            </div>
          )}
          <Field>
            <FieldLabel>Clear after</FieldLabel>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button type="button" variant="outline" className="justify-between" />}
              >
                {clearAfterChoices.find(({ value }) => value === clearAfter)?.label}
                <ChevronDownIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-48">
                <DropdownMenuRadioGroup
                  value={clearAfter}
                  onValueChange={(value: ClearAfter) => setClearAfter(value)}
                >
                  {clearAfterChoices.map(({ value, label }) => (
                    <DropdownMenuRadioItem key={value} value={value}>
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Field>
          <DialogFooter>
            {current && (
              <Button
                type="button"
                variant="ghost"
                disabled={update.isPending}
                onClick={() => void save(null)}
              >
                Clear status
              </Button>
            )}
            <Button type="submit" disabled={update.isPending || (!emoji && !text.trim())}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
