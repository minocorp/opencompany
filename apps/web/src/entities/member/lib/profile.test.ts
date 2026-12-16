import { expect, test } from 'vite-plus/test';
import { nameLookup, unknownPerson } from './profile.ts';

test('names a missing person the same way everywhere', () => {
  const nameOf = nameLookup(new Map([['ada', { name: 'Ada' }]]));
  expect(nameOf('ada')).toBe('Ada');
  expect(nameOf('gone')).toBe(unknownPerson);
});
