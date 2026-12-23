import { describe, expect, it, vi } from 'vitest';
import { keepStorage } from './persistStorage.ts';

const storage = (persisted: boolean, granted: boolean) => ({
  persisted: vi.fn(async () => persisted),
  persist: vi.fn(async () => granted),
});

describe('keepStorage', () => {
  it('asks once per start and reports the answer', async () => {
    const s = storage(false, true);
    expect(await keepStorage(s)).toBe(true);
    expect(s.persist).toHaveBeenCalledOnce();
    expect(await keepStorage(storage(false, false))).toBe(false);
  });

  it('does not ask when the data is already kept', async () => {
    const s = storage(true, false);
    expect(await keepStorage(s)).toBe(true);
    expect(s.persist).not.toHaveBeenCalled();
  });

  it('never throws, also where the browser has no such thing', async () => {
    expect(await keepStorage({ persisted: () => Promise.reject(new Error('no')), persist: vi.fn() })).toBe(false);
    expect(await keepStorage({} as StorageManager)).toBe(false);
  });
});
