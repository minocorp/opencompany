import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vite-plus/test';
import { openEndpoint, sealEndpoint } from './endpoints.ts';

describe('endpoints', () => {
  const device = { token: 'ab'.repeat(32), environment: 'production' as const, server: 'key' };

  it('reads endpoints sealed before push types as alerts', () => {
    const secret = randomBytes(32);
    expect(openEndpoint(secret, sealEndpoint(secret, device))).toEqual({
      ...device,
      pushType: 'alert',
    });
  });

  it('keeps a VoIP endpoint VoIP', () => {
    const secret = randomBytes(32);
    const id = sealEndpoint(secret, { ...device, pushType: 'voip' });
    expect(openEndpoint(secret, id)?.pushType).toBe('voip');
    expect(openEndpoint(randomBytes(32), id)).toBeNull();
  });
});
