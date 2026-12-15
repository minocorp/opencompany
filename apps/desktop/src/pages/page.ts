import type { ScreenSource } from '../main/channels.ts';

/** What the preload gives the app's own pages. */
export type PageBridge = {
  connect(address: string): Promise<{ error: string | null }>;
  currentServer(): Promise<string | null>;
  retry(): void;
  changeServer(): void;
  sources(): Promise<ScreenSource[]>;
  choose(choice: { id: string; audio: boolean } | null): void;
};

export const page = (window as unknown as { opencompanyPage: PageBridge }).opencompanyPage;
