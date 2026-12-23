import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { saveTextFile } from './saveFile.ts';

const { writeFile, share } = vi.hoisted(() => ({ writeFile: vi.fn(), share: vi.fn() }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { rmdir: () => Promise.reject(new Error('missing')), writeFile },
}));
vi.mock('@capacitor/share', () => ({ Share: { share } }));

beforeEach(() => {
  vi.stubEnv('VITE_NATIVE', '1');
  writeFile.mockReset().mockResolvedValue({ uri: 'file:///cache/export/x.json' });
  share.mockReset().mockResolvedValue({});
});
afterAll(() => vi.unstubAllEnvs());

it('tells a closed share sheet from a file that was handed over', async () => {
  expect(await saveTextFile('x.json', '{}')).toBe('saved');
  share.mockRejectedValue(new Error('Share canceled'));
  expect(await saveTextFile('x.json', '{}')).toBe('cancelled');
});

it('does not hide a failed write or a share that does not start', async () => {
  share.mockRejectedValue(new Error('No app'));
  await expect(saveTextFile('x.json', '{}')).rejects.toThrow('No app');
  writeFile.mockRejectedValue(new Error('No space left'));
  await expect(saveTextFile('x.json', '{}')).rejects.toThrow('No space left');
});
