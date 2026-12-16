import { expect, test } from 'vite-plus/test';
import { describeDevice } from './device.ts';

const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15';

test('browsers on iOS are named after the browser, not Safari', () => {
  expect(
    describeDevice(`${iPhone} (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`),
  ).toBe('Chrome on iOS');
  expect(
    describeDevice(`${iPhone} (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15`),
  ).toBe('Firefox on iOS');
  expect(
    describeDevice(
      `${iPhone} (KHTML, like Gecko) EdgiOS/131.0.2903.68 Version/18.0 Mobile/15E148 Safari/604.1`,
    ),
  ).toBe('Edge on iOS');
  expect(
    describeDevice(`${iPhone} (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1`),
  ).toBe('Safari on iOS');
});

test('desktop and Android browsers keep their names', () => {
  expect(
    describeDevice(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ),
  ).toBe('Chrome on macOS');
  expect(
    describeDevice(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    ),
  ).toBe('Edge on Windows');
  expect(
    describeDevice(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0',
    ),
  ).toBe('Edge on Android');
});

test('a missing user agent is an unknown device', () => {
  expect(describeDevice(null)).toBe('Unknown device');
});
