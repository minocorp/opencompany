import { expect, test } from 'vite-plus/test';
import { callToJoin } from './admission.ts';

const admitted = { id: 'request-1', status: 'admitted', callId: 'call-1' } as const;

test('an admitted request joins its call', () => {
  expect(callToJoin(admitted, null)).toBe('call-1');
});

test('a request that was already tried does not join again', () => {
  expect(callToJoin(admitted, 'request-1')).toBeNull();
  expect(callToJoin({ ...admitted, id: 'request-2' }, 'request-1')).toBe('call-1');
});

test('a request that is not admitted yet joins nothing', () => {
  expect(callToJoin(undefined, null)).toBeNull();
  expect(callToJoin({ id: 'request-1', status: 'pending', callId: 'call-1' }, null)).toBeNull();
  expect(callToJoin({ id: 'request-1', status: 'admitted', callId: null }, null)).toBeNull();
});
