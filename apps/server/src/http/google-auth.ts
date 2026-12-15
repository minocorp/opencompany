import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { userIdentities, users } from '@opencompany/db/schema';
import { sessionCookie } from '../auth/cookie.ts';
import { Challenge, desktopReturn, issueDesktopCode } from '../auth/desktop.ts';
import type { ExternalIdentity } from '../auth/google.ts';
import { mayJoin } from '../auth/join.ts';
import { validateSession } from '../auth/sessions.ts';
import type { Services } from '../services.ts';
import { startSession } from './start-session.ts';

const flowCookie = 'oc_google';
const flowLifetime = 10 * 60;

const Flow = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  redirect: z.string(),
  intent: z.enum(['sign-in', 'link']),
  challenge: Challenge.optional(),
});
type Flow = z.infer<typeof Flow>;

type Failure =
  | 'google_failed'
  | 'google_unverified'
  | 'account_exists'
  | 'invitation_required'
  | 'google_in_use'
  | 'google_already_connected';

function safeRedirect(target: string | undefined) {
  return target?.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')
    ? target
    : '/';
}

function invitationOf(redirect: string) {
  return /^\/invite\/([^/?#]+)/.exec(redirect)?.[1];
}

function readFlow(value: string | undefined) {
  if (!value) return null;
  try {
    const flow = Flow.safeParse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    return flow.success ? flow.data : null;
  } catch {
    return null;
  }
}

export function googleAuth(services: Services) {
  const { db, google, secureCookies, signUpMode, publicUrl, logger } = services;
  const cookieOptions = {
    httpOnly: true,
    secure: secureCookies,
    sameSite: 'Lax',
    path: '/auth/google',
  } as const;

  function signInPage(redirect: string, error?: Failure) {
    const url = new URL('/sign-in', publicUrl);
    if (redirect !== '/') url.searchParams.set('redirect', redirect);
    if (error) url.searchParams.set('error', error);
    return url.pathname + url.search;
  }

  function withError(target: string, error: Failure) {
    const url = new URL(target, publicUrl);
    url.searchParams.set('error', error);
    return url.pathname + url.search;
  }

  function fail(c: Context, flow: Pick<Flow, 'intent' | 'redirect' | 'challenge'>, error: Failure) {
    if (flow.challenge) return c.redirect(desktopReturn({ error, redirect: flow.redirect }));
    return c.redirect(
      flow.intent === 'link' ? withError(flow.redirect, error) : signInPage(flow.redirect, error),
    );
  }

  async function signedInHuman(c: Context) {
    const token = sessionCookie.read(c.req.raw.headers);
    const session = token ? await validateSession(db, token) : null;
    return session?.user.kind === 'human' ? session.user : null;
  }

  async function enter(c: Context, userId: string, { redirect, challenge }: Flow) {
    if (challenge) {
      const code = await issueDesktopCode(db, userId, challenge);
      return c.redirect(desktopReturn({ code, redirect }));
    }
    const headers = await startSession(services, c, userId);
    c.header('Set-Cookie', headers['Set-Cookie'], { append: true });
    return c.redirect(redirect);
  }

  async function ownerOf(identity: ExternalIdentity) {
    const [linked] = await db
      .select({ userId: userIdentities.userId })
      .from(userIdentities)
      .where(
        and(eq(userIdentities.provider, 'google'), eq(userIdentities.subject, identity.subject)),
      );
    return linked?.userId ?? null;
  }

  async function connect(userId: string, identity: ExternalIdentity) {
    const [row] = await db
      .insert(userIdentities)
      .values({ userId, provider: 'google', subject: identity.subject, email: identity.email })
      .onConflictDoNothing()
      .returning({ id: userIdentities.id });
    return row !== undefined;
  }

  async function signIn(c: Context, flow: Flow, identity: ExternalIdentity) {
    const linked = await ownerOf(identity);
    if (linked) return enter(c, linked, flow);

    const [existing] = await db
      .select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.email, identity.email));
    if (existing) {
      if (!existing.emailVerifiedAt || !(await connect(existing.id, identity)))
        return fail(c, flow, 'account_exists');
      return enter(c, existing.id, flow);
    }

    if (!(await mayJoin(db, signUpMode, invitationOf(flow.redirect))))
      return fail(c, flow, 'invitation_required');
    const created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          kind: 'human',
          name: identity.name || identity.email.split('@')[0]!,
          email: identity.email,
          emailVerifiedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (!user) return null;
      await tx.insert(userIdentities).values({
        userId: user.id,
        provider: 'google',
        subject: identity.subject,
        email: identity.email,
      });
      return user.id;
    });
    if (!created) return fail(c, flow, 'account_exists');
    return enter(c, created, flow);
  }

  async function link(c: Context, flow: Flow, identity: ExternalIdentity) {
    const user = await signedInHuman(c);
    if (!user) return c.redirect(signInPage(flow.redirect));

    const linked = await ownerOf(identity);
    if (linked && linked !== user.id) return fail(c, flow, 'google_in_use');
    if (!linked && !(await connect(user.id, identity)))
      return fail(c, flow, 'google_already_connected');
    if (identity.email === user.email && !user.emailVerifiedAt)
      await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
    return c.redirect(flow.redirect);
  }

  return new Hono()
    .get('/', async (c) => {
      if (!google) return c.notFound();
      const redirect = safeRedirect(c.req.query('redirect'));
      const intent = c.req.query('intent') === 'link' ? 'link' : 'sign-in';
      if (intent === 'link' && !(await signedInHuman(c))) return c.redirect(signInPage(redirect));
      const desktop = intent === 'sign-in' && c.req.query('client') === 'desktop';
      const challenge = desktop ? Challenge.safeParse(c.req.query('challenge')).data : undefined;
      if (desktop && !challenge) return c.text('A desktop sign-in needs a challenge', 400);

      try {
        const { url, checks } = await google.start();
        const flow: Flow = { ...checks, redirect, intent, ...(challenge && { challenge }) };
        setCookie(c, flowCookie, Buffer.from(JSON.stringify(flow)).toString('base64url'), {
          ...cookieOptions,
          maxAge: flowLifetime,
        });
        return c.redirect(url.href);
      } catch (error) {
        logger.error({ error }, 'google sign-in could not start');
        return fail(c, { intent, redirect, ...(challenge && { challenge }) }, 'google_failed');
      }
    })
    .get('/callback', async (c) => {
      const flow = readFlow(getCookie(c, flowCookie));
      deleteCookie(c, flowCookie, cookieOptions);
      if (!google || !flow) return c.redirect(signInPage('/', 'google_failed'));
      if (c.req.query('error')) {
        if (flow.challenge) return c.redirect(desktopReturn({ redirect: flow.redirect }));
        return c.redirect(flow.intent === 'link' ? flow.redirect : signInPage(flow.redirect));
      }

      const requested = new URL(c.req.url);
      let identity: ExternalIdentity;
      try {
        identity = await google.finish(
          new URL(requested.pathname + requested.search, publicUrl),
          flow,
        );
      } catch (error) {
        logger.warn({ error }, 'google sign-in failed');
        return fail(c, flow, 'google_failed');
      }
      if (!identity.emailVerified) return fail(c, flow, 'google_unverified');
      return flow.intent === 'link' ? link(c, flow, identity) : signIn(c, flow, identity);
    });
}
