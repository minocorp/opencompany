import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, lte } from 'drizzle-orm';
import { z } from 'zod';
import { desktopSignIns } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

/**
 * The desktop app signs in with Google in the system browser (RFC 8252). The browser comes back
 * to the app with a one-time code, which only the app that made the challenge can redeem (RFC 7636).
 */
const codeLifetime = 60 * 1000;

export const Challenge = z.string().regex(/^[\w-]{43}$/);

export const DesktopRedemption = z.object({
  code: z.string().min(1).max(200),
  verifier: z.string().regex(/^[\w-]{43,128}$/),
});

export function desktopReturn(params: Record<string, string>) {
  return `opencompany://auth?${new URLSearchParams(params).toString()}`;
}

export async function issueDesktopCode(db: Database, userId: string, challenge: string) {
  const code = generateToken();
  await db.delete(desktopSignIns).where(lte(desktopSignIns.expiresAt, new Date()));
  await db.insert(desktopSignIns).values({
    userId,
    codeHash: hashToken(code),
    challenge,
    expiresAt: new Date(Date.now() + codeLifetime),
  });
  return code;
}

export async function redeemDesktopCode(db: Database, code: string, verifier: string) {
  const [issued] = await db
    .delete(desktopSignIns)
    .where(
      and(eq(desktopSignIns.codeHash, hashToken(code)), gt(desktopSignIns.expiresAt, new Date())),
    )
    .returning({ userId: desktopSignIns.userId, challenge: desktopSignIns.challenge });
  if (!issued) return null;
  const expected = Buffer.from(issued.challenge);
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  return expected.length === actual.length && timingSafeEqual(expected, actual)
    ? issued.userId
    : null;
}
