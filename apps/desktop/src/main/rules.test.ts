import { describe, expect, it } from 'vite-plus/test';
import {
  deepLinkIn,
  googleSignIn,
  isExternal,
  isInside,
  isOpencompany,
  notification,
  parseDeepLink,
  safePath,
  serverOrigin,
} from './rules.ts';

const origin = 'https://company.example.com';

describe('server address', () => {
  it('accepts a host, adds https and drops the path', () => {
    expect(serverOrigin('company.example.com')).toBe(origin);
    expect(serverOrigin('  https://company.example.com/c/123 ')).toBe(origin);
    expect(serverOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('refuses what cannot be a server', () => {
    expect(serverOrigin('')).toBeNull();
    expect(serverOrigin('ftp://company.example.com')).toBeNull();
    expect(serverOrigin('file:///etc/passwd')).toBeNull();
    expect(serverOrigin('https://user:pass@company.example.com')).toBeNull();
    expect(serverOrigin('https://exa mple.com')).toBeNull();
  });
});

describe('navigation', () => {
  it('keeps the server inside the app and only the server', () => {
    expect(isInside(`${origin}/acme/c/1`, origin)).toBe(true);
    expect(isInside('https://company.example.com.evil.test/', origin)).toBe(false);
    expect(isInside('http://company.example.com/', origin)).toBe(false);
    expect(isInside(`${origin}/`, null)).toBe(false);
  });

  it('hands only web and mail links to the system', () => {
    expect(isExternal('https://github.com')).toBe(true);
    expect(isExternal('mailto:a@example.com')).toBe(true);
    expect(isExternal('file:///Applications/Calculator.app')).toBe(false);
    expect(isExternal('javascript:alert(1)')).toBe(false);
    expect(isExternal('smb://share')).toBe(false);
  });

  it('sends google sign-in to the system browser, but not connecting google', () => {
    expect(googleSignIn(`${origin}/auth/google?redirect=%2Facme`, origin)).toBe('/acme');
    expect(googleSignIn(`${origin}/auth/google`, origin)).toBe('/');
    expect(googleSignIn(`${origin}/auth/google?redirect=%2F%2Fevil.test`, origin)).toBe('/');
    expect(googleSignIn(`${origin}/auth/google?intent=link`, origin)).toBeNull();
    expect(googleSignIn(`${origin}/auth/google/callback`, origin)).toBeNull();
    expect(googleSignIn('https://evil.test/auth/google', origin)).toBeNull();
  });

  it('accepts only paths inside the server', () => {
    expect(safePath('/acme/c/1?thread=2')).toBe('/acme/c/1?thread=2');
    expect(safePath('//evil.test')).toBeNull();
    expect(safePath('/\\evil.test')).toBeNull();
    expect(safePath('https://evil.test')).toBeNull();
    expect(safePath(null)).toBeNull();
  });

  it('refuses paths that the URL parser turns into another host', () => {
    expect(safePath('/\t/evil.test')).toBeNull();
    expect(safePath('/\n/evil.test')).toBeNull();
    expect(parseDeepLink('opencompany://open?path=%2F%09%2Fevil.test')).toBeNull();
    expect(googleSignIn(`${origin}/auth/google?redirect=%2F%09%2Fevil.test`, origin)).toBe('/');
  });
});

describe('deep links', () => {
  it('opens a path on the server', () => {
    expect(parseDeepLink('opencompany://open?path=%2Facme%2Fc%2F1')).toEqual({
      kind: 'open',
      path: '/acme/c/1',
    });
    expect(parseDeepLink('opencompany://open?path=https%3A%2F%2Fevil.test')).toBeNull();
  });

  it('carries the result of google sign-in', () => {
    expect(parseDeepLink('opencompany://auth?code=abc&redirect=%2Facme')).toEqual({
      kind: 'auth',
      code: 'abc',
      error: null,
      redirect: '/acme',
    });
    expect(parseDeepLink('opencompany://auth?error=google_failed')).toEqual({
      kind: 'auth',
      code: null,
      error: 'google_failed',
      redirect: '/',
    });
  });

  it('ignores anything else', () => {
    expect(parseDeepLink('https://company.example.com')).toBeNull();
    expect(parseDeepLink('opencompany://delete-everything')).toBeNull();
    expect(parseDeepLink('not a url')).toBeNull();
  });

  it('finds a link among launch arguments', () => {
    expect(deepLinkIn(['/app', '--flag', 'opencompany://open?path=%2F'])).toBe(
      'opencompany://open?path=%2F',
    );
    expect(deepLinkIn(['/app'])).toBeNull();
  });
});

describe('notifications from the page', () => {
  const valid = { title: '#general', body: 'hi', url: '/acme/c/1', tag: 'c1' };

  it('passes a well-formed notification and trims long text', () => {
    expect(notification(valid)).toEqual(valid);
    expect(notification({ ...valid, body: 'x'.repeat(5000) })?.body).toHaveLength(1000);
  });

  it('refuses links out of the server and malformed input', () => {
    expect(notification({ ...valid, url: 'https://evil.test' })).toBeNull();
    expect(notification({ ...valid, title: 1 })).toBeNull();
    expect(notification(null)).toBeNull();
  });
});

describe('server check', () => {
  it('recognises the options opencompany serves', () => {
    expect(isOpencompany({ signUp: 'open', passwordReset: false, google: true })).toBe(true);
    expect(isOpencompany({ signUp: 'maybe', google: true })).toBe(false);
    expect(isOpencompany('<html>')).toBe(false);
  });
});
