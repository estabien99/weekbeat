import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareText } from './shareText.ts';

const browser = (share?: () => Promise<void>, writeText = vi.fn(() => Promise.resolve())) => {
  vi.stubGlobal('navigator', { ...(share ? { share } : {}), clipboard: { writeText } });
  return writeText;
};

describe('shareText', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the share menu and says when it was closed', async () => {
    const copy = browser(() => Promise.resolve());
    expect(await shareText('hi')).toBe('shared');
    browser(() => Promise.reject(new DOMException('', 'AbortError')), copy);
    expect(await shareText('hi')).toBe('cancelled');
    expect(copy).not.toHaveBeenCalled();
  });

  it('copies the text without a share menu, or when it is not allowed', async () => {
    const copy = browser();
    expect(await shareText('hi')).toBe('copied');
    browser(() => Promise.reject(new DOMException('', 'NotAllowedError')), copy);
    expect(await shareText('hi')).toBe('copied');
    expect(copy).toHaveBeenCalledTimes(2);
  });

  it('throws when nothing works', async () => {
    browser(
      undefined,
      vi.fn(() => Promise.reject(new Error('no'))),
    );
    await expect(shareText('hi')).rejects.toThrow('no');
  });
});
