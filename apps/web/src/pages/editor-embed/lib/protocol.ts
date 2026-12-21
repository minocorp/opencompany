export const protocol = 'opencompany-editor/1';

export type Scheme = 'light' | 'dark';

export type Appearance = { scheme: Scheme; textSize: number };

export type Person = { id: string; name: string };

export type Collaborator = Person & { color: string };

export type Format =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'paragraph'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote'
  | 'codeBlock';

export type Init = {
  type: 'init';
  documentId: string;
  user: Person;
  appearance: Appearance;
  editable: boolean;
  placeholder?: string;
  people?: Person[];
};

type Command =
  | { type: 'format'; command: Format }
  | { type: 'insertMention'; user: Person }
  | { type: 'insertIssue'; issue: { id: string; identifier: string; title: string } }
  | { type: 'insertImage'; file: { id: string; name: string } }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'focus' }
  | { type: 'blur' };

export type SocketEvent =
  | { type: 'socket.opened'; id: string }
  | { type: 'socket.message'; id: string; data: string }
  | { type: 'socket.closed'; id: string; code: number; reason: string }
  | { type: 'socket.error'; id: string };

export type HostMessage = Init | Command | SocketEvent | ({ type: 'appearance' } & Appearance);

export type SyncStatus = 'connecting' | 'connected' | 'synced' | 'offline';

export type EditorState = { marks: string[]; block: Format; canUndo: boolean; canRedo: boolean };

export type EditorMessage =
  | { type: 'ready'; version: typeof protocol }
  | ({ type: 'state' } & EditorState)
  | { type: 'mention'; query: string | null }
  | { type: 'openLink'; url: string }
  | { type: 'sync'; status: SyncStatus; unsynced: number }
  | { type: 'peers'; peers: Collaborator[] }
  | { type: 'error'; message: string }
  | { type: 'socket.open'; id: string; url: string; protocols: string[] }
  | { type: 'socket.send'; id: string; data: string }
  | { type: 'socket.close'; id: string; code?: number; reason?: string };
