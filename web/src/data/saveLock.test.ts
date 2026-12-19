import { expect, test } from 'vitest';
import { isSaving, whileSaving } from './saveLock';

test('the page is held only while a save runs, even when it fails', async () => {
  expect(isSaving()).toBe(false);
  let release!: () => void;
  const p = whileSaving(() => new Promise<void>((r) => { release = r; }));
  expect(isSaving()).toBe(true);
  release();
  await p;
  expect(isSaving()).toBe(false);
  await expect(whileSaving(() => Promise.reject(new Error('nope')))).rejects.toThrow('nope');
  expect(isSaving()).toBe(false);
});
