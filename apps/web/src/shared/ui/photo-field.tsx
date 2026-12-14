import { useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { squareAvatar } from '../lib/avatar-image.ts';

export function PhotoField({
  preview,
  hasPhoto,
  busy,
  onUpload,
  onRemove,
}: {
  preview: ReactNode;
  hasPhoto: boolean;
  busy: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    try {
      onUpload(await squareAvatar(file));
    } catch {
      toast.error('Could not read that image');
    }
  }

  return (
    <div className="flex items-center gap-4">
      {preview}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          Upload photo
        </Button>
        {hasPhoto && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
            Remove
          </Button>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
