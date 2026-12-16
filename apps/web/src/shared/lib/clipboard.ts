import { toast } from 'sonner';

export async function copyText(text: string, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
    return true;
  } catch {
    toast.error('Could not copy to the clipboard');
    return false;
  }
}
