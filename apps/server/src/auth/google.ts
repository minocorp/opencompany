import * as oidc from 'openid-client';
import { personNameLength } from '../lib/text.ts';

export type ExternalIdentity = {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string;
};

type AuthorizationChecks = { state: string; nonce: string; verifier: string };

export type IdentityProvider = {
  start: () => Promise<{ url: URL; checks: AuthorizationChecks }>;
  finish: (callbackUrl: URL, checks: AuthorizationChecks) => Promise<ExternalIdentity>;
};

const issuer = new URL('https://accounts.google.com');

export function createGoogle({
  clientId,
  clientSecret,
  redirectUri,
}: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): IdentityProvider {
  let configuration: Promise<oidc.Configuration> | undefined;
  const configure = () =>
    (configuration ??= oidc.discovery(issuer, clientId, clientSecret).catch((error: unknown) => {
      configuration = undefined;
      throw error;
    }));

  return {
    async start() {
      const config = await configure();
      const checks = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
      };
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid email profile',
        code_challenge: await oidc.calculatePKCECodeChallenge(checks.verifier),
        code_challenge_method: 'S256',
        state: checks.state,
        nonce: checks.nonce,
        prompt: 'select_account',
      });
      return { url, checks };
    },
    async finish(callbackUrl, checks) {
      const config = await configure();
      const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
        pkceCodeVerifier: checks.verifier,
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims || typeof claims.email !== 'string') throw new Error('Google sent no email');
      return {
        subject: claims.sub,
        email: claims.email.trim().toLowerCase(),
        emailVerified: claims.email_verified === true,
        name: typeof claims.name === 'string' ? claims.name.trim().slice(0, personNameLength) : '',
      };
    },
  };
}
