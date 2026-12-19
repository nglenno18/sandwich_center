import { expect, test } from 'vitest';
import { cancelSave, isSaving, SaveCancelled, whileSaving } from './saveLock';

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

test('Cancel stops waiting at once, releases the page, and tells the save to stop', async () => {
  let seen: AbortSignal | undefined;
  const p = whileSaving((signal) => { seen = signal; return new Promise<void>(() => {}); });
  expect(isSaving()).toBe(true);
  cancelSave();
  await expect(p).rejects.toBeInstanceOf(SaveCancelled);
  expect(isSaving()).toBe(false);
  expect(seen?.aborted).toBe(true);
});
