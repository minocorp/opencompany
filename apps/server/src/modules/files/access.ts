import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { files } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireDocument } from '../documents/model.ts';
import { requireMessage } from '../messages/access.ts';

export async function requireReadableFile(db: Database, fileId: string, userId: string) {
  const [file] = await db
    .select({
      id: files.id,
      name: files.name,
      contentType: files.contentType,
      size: files.size,
      uploaderId: files.uploaderId,
      messageId: files.messageId,
      documentId: files.documentId,
    })
    .from(files)
    .where(eq(files.id, fileId));
  if (!file) throw new ORPCError('NOT_FOUND');
  if (file.documentId) {
    await requireDocument(db, file.documentId, userId);
    return file;
  }
  if (!file.messageId) {
    if (file.uploaderId !== userId) throw new ORPCError('NOT_FOUND');
    return file;
  }
  const { message } = await requireMessage(db, file.messageId, userId);
  if (message.deletedAt) throw new ORPCError('NOT_FOUND');
  return file;
}
