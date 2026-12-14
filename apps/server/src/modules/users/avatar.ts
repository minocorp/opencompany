import { randomUUIDv7 } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { users } from '@opencompany/db/schema';
import type { StoredImage } from '@opencompany/db/schema';
import type { Services } from '../../services.ts';
import { announceProfile } from './profile.ts';

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const imageMaxBytes = 2 * 1024 * 1024;

export async function storeImage(services: Services, file: File): Promise<StoredImage> {
  const contentType = file.type.split(';')[0]!.trim().toLowerCase();
  if (!imageTypes.has(contentType))
    throw new ORPCError('BAD_REQUEST', { message: 'Use a PNG, JPEG, WebP or GIF image' });
  if (file.size === 0 || file.size > imageMaxBytes)
    throw new ORPCError('PAYLOAD_TOO_LARGE', { message: 'Use an image up to 2 MB' });
  const image = { id: randomUUIDv7(), contentType, size: file.size };
  await services.storage.put({ ...image, name: 'avatar' }, file);
  return image;
}

export async function discardImage(services: Services, image: StoredImage | null) {
  if (!image) return;
  await services.storage.delete(image.id).catch((error: unknown) => {
    services.logger.warn({ err: error, imageId: image.id }, 'failed to delete old image');
  });
}

export async function replaceAvatar(
  services: Services,
  actorId: string,
  userId: string,
  avatar: StoredImage | null,
) {
  const previous = await services.events.write(actorId, async (tx, emit) => {
    const [current] = await tx
      .select({ avatar: users.avatar })
      .from(users)
      .where(eq(users.id, userId))
      .for('update');
    await tx.update(users).set({ avatar }).where(eq(users.id, userId));
    await announceProfile(tx, emit, userId);
    return current?.avatar ?? null;
  });
  await discardImage(services, previous);
}
