import { webcrypto } from 'node:crypto';

import { afterEach, expect, it, vi } from 'vitest';

import { draftDigest, fraction } from './quality';
afterEach(() => vi.unstubAllGlobals());
it('binds the exact ordered Chinese observations and actions with UTF-16 lengths', async () => {
  vi.stubGlobal('crypto', webcrypto);
  expect(await draftDigest('C1 观察\r\n练习😀', '行动')).toBe(
    '0e67767a625c3bf13a00519ff2184bee4e2d9c24088a9f688f30ce83a02ddb52',
  );
  expect(await draftDigest('C1 观察', '练习😀\n行动')).not.toBe(
    await draftDigest('C1 观察\n练习😀', '行动'),
  );
});
it('distinguishes audited zero errors from no observations', () => {
  expect(fraction(0, 0)).toContain('未测');
  expect(fraction(0, 8)).toBe('0.0%（0 / 8）');
});
