import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

const Sealed = z.object({
  token: z.string().regex(/^[0-9a-f]{64,200}$/),
  environment: z.enum(['production', 'development']),
  server: z.base64url(),
  pushType: z.enum(['alert', 'voip']).default('alert'),
});

export type Device = z.infer<typeof Sealed>;

const ivLength = 12;
const tagLength = 16;

export function keyHash(publicKey: Buffer) {
  return createHash('sha256').update(publicKey).digest('base64url');
}

export function sealEndpoint(secret: Buffer, device: z.input<typeof Sealed>) {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(device), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
}

export function openEndpoint(secret: Buffer, id: string): Device | null {
  const sealed = Buffer.from(id, 'base64url');
  if (sealed.length <= ivLength + tagLength) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', secret, sealed.subarray(0, ivLength));
    decipher.setAuthTag(sealed.subarray(sealed.length - tagLength));
    const plain = Buffer.concat([
      decipher.update(sealed.subarray(ivLength, sealed.length - tagLength)),
      decipher.final(),
    ]);
    const device = Sealed.safeParse(JSON.parse(plain.toString('utf8')));
    return device.success ? device.data : null;
  } catch {
    return null;
  }
}
