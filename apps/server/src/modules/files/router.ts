import { randomUUIDv7 } from 'node:crypto';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { files as table } from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { requireDocument } from '../documents/model.ts';
import { Attachment } from '../messages/model.ts';
import { requireMember } from '../workspaces/access.ts';

const Dimension = z.coerce.number().int().positive().max(100_000).optional();
const ContentType = /^[\w.+-]+\/[\w.+-]+$/;

export const files = {
  upload: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/files',
        summary: 'Upload a file for a message or a page',
        description:
          'Send it as multipart form data. For a message, pass its id in `fileIds` when sending. For a page, pass `documentId` here and link `/files/{id}` in the page.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        documentId: z.uuid().optional(),
        file: z.file(),
        width: Dimension,
        height: Dimension,
      }),
    )
    .output(Attachment)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      if (input.documentId) {
        const document = await requireDocument(context.db, input.documentId, context.actor.id);
        if (document.workspaceId !== input.workspaceId) throw new ORPCError('NOT_FOUND');
      }
      if (input.file.size === 0) throw new ORPCError('BAD_REQUEST', { message: 'File is empty' });
      if (input.file.size > context.maxUploadBytes)
        throw new ORPCError('PAYLOAD_TOO_LARGE', { message: 'File is too large' });

      const type = input.file.type.split(';')[0]!.trim().toLowerCase();
      const values = {
        id: randomUUIDv7(),
        workspaceId: input.workspaceId,
        uploaderId: context.actor.id,
        name: fileName(input.file.name),
        contentType: ContentType.test(type) ? type : 'application/octet-stream',
        size: input.file.size,
        width: input.width ?? null,
        height: input.height ?? null,
      };
      const record = { ...values, documentId: input.documentId ?? null };
      await context.storage.put(values, input.file);
      await context.db.insert(table).values(record);
      return values;
    }),
};

function fileName(name: string) {
  const cleaned = name
    .replaceAll(/[\p{Cc}/\\]/gu, '')
    .trim()
    .slice(0, 255);
  return cleaned || 'file';
}
