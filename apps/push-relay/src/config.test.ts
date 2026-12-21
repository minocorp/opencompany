import { describe, expect, it } from 'vite-plus/test';
import { endpointKey, loadConfig } from './config.ts';

const env = {
  PUBLIC_URL: 'https://push.example.com/',
  RELAY_SECRET: 'a'.repeat(48),
  APNS_KEY: '-----BEGIN PRIVATE KEY-----\\nkey\\n-----END PRIVATE KEY-----',
  APNS_KEY_ID: 'ABCDE12345',
  APNS_TEAM_ID: 'TEAM123456',
  APNS_TOPIC: 'com.example.app',
};

describe('loadConfig', () => {
  it('derives a 32 byte endpoint key from the relay secret', () => {
    const config = loadConfig(env);
    expect(config.secret).toHaveLength(32);
    expect(config.secret).toEqual(endpointKey(env.RELAY_SECRET));
    expect(config.secret).not.toEqual(endpointKey('b'.repeat(48)));
  });

  it('reads the origin and restores newlines in the apns key', () => {
    const config = loadConfig(env);
    expect(config.origin).toBe('https://push.example.com');
    expect(config.apns.key).toBe('-----BEGIN PRIVATE KEY-----\nkey\n-----END PRIVATE KEY-----');
    expect(config.port).toBe(3000);
  });

  it('rejects a short relay secret', () => {
    expect(() => loadConfig({ ...env, RELAY_SECRET: 'short' })).toThrow();
  });
});
