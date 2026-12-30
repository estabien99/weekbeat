import { describe, expect, it, vi } from 'vitest';
import de from '../../home-assistant/weekbeat-erinnerungen.yaml?raw';
import en from '../../home-assistant/weekbeat-reminders.yaml?raw';
import {
  BLUEPRINT,
  homeAssistant,
  hookUrl,
  importLink,
  isHookUrl,
  newHookId,
  parseAddress,
  postHook,
} from './homeAssistant.ts';

const HOOK = newHookId(new Uint8Array(16).fill(171));

describe('address', () => {
  it.each([
    ['homeassistant.local:8123', 'http://homeassistant.local:8123', true],
    [' http://192.168.178.20:8123/lovelace/0 ', 'http://192.168.178.20:8123', true],
    ['172.20.0.3:8123', 'http://172.20.0.3:8123', true],
    ['homeassistant:8123', 'http://homeassistant:8123', true],
    ['http://ha.fritz.box', 'http://ha.fritz.box', true],
    ['http://[fd00::1]:8123', 'http://[fd00::1]:8123', true],
    ['https://ha.example.org/config', 'https://ha.example.org', false],
    ['ha.example.org', 'https://ha.example.org', false],
    ['https://homeassistant.local:8123', 'https://homeassistant.local:8123', false],
  ])('takes %s', (typed, address, home) => expect(parseAddress(typed)).toEqual({ address, home }));

  it('sends nothing unencrypted over the internet', () => {
    for (const a of ['http://ha.example.org', 'http://8.8.8.8:8123', 'http://172.32.0.1', 'http://[2001:db8::1]'])
      expect(parseAddress(a)).toEqual({ error: 'insecure' });
  });

  it('refuses what is no address', () => {
    for (const a of ['', '   ', 'zwei wörter', 'ftp://ha.local', 'javascript:alert(1)', 'https://me:pw@ha.example.org'])
      expect(parseAddress(a)).toEqual({ error: 'invalid' });
  });
});

describe('webhook', () => {
  it('has an address nobody can guess', () => {
    expect(HOOK).toBe(`weekbeat-${'ab'.repeat(16)}`);
    expect(newHookId()).not.toBe(newHookId());
  });

  it('only accepts its own kind of address', () => {
    const url = hookUrl('https://ha.example.org', HOOK);
    expect(isHookUrl(url)).toBe(true);
    for (const bad of [
      `${url}?x=1`,
      `${url}/`,
      'https://ha.example.org/api/webhook/other',
      `https://ha.example.org/api/services/${HOOK}`,
      `https://me:pw@ha.example.org/api/webhook/${HOOK}`,
      HOOK,
      undefined,
    ])
      expect(isHookUrl(bad)).toBe(false);
  });

  it('posts JSON without cookies, and names the home network only for http', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('')));
    await postHook(hookUrl('https://ha.example.org', HOOK), { sessions: [] }, fetchFn);
    await postHook(hookUrl('http://ha.local', HOOK), { test: true, title: 'a', text: 'b' }, fetchFn);
    await postHook(hookUrl('http://localhost:8123', HOOK), { sessions: [] }, fetchFn);
    const [first, second, third] = fetchFn.mock.calls.map((c) => c[1]);
    expect(first).toMatchObject({ method: 'POST', credentials: 'omit', body: '{"sessions":[]}' });
    expect(first).not.toHaveProperty('targetAddressSpace');
    expect(second).toMatchObject({ targetAddressSpace: 'local', body: '{"test":true,"title":"a","text":"b"}' });
    expect(third).toMatchObject({ targetAddressSpace: 'loopback' });
  });

  it('fails on an error answer and on a foreign address', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 502 })));
    await expect(postHook(hookUrl('https://ha.example.org', HOOK), { sessions: [] }, fetchFn)).rejects.toThrow('502');
    await expect(postHook('https://ha.example.org/api/states', { sessions: [] }, fetchFn)).rejects.toThrow('webhook');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('declares what is sent and brings nothing back', async () => {
    expect(homeAssistant.permissions).toHaveLength(1);
    expect(await homeAssistant.sync({ settings: {}, from: '', to: '' })).toEqual({});
  });
});

describe('blueprints', () => {
  /** Everything except what the person reads. */
  const logic = (yaml: string) =>
    yaml
      .split('\n')
      .filter((l) => !/^\s*(#|name:|description:|source_url:)/.test(l))
      .join('\n');

  it('do the same in both languages', () => {
    expect(logic(de)).toBe(logic(en));
    expect(logic(de)).toContain('trigger: webhook');
  });

  it('are where the import links point', () => {
    expect(de).toContain(`source_url: ${BLUEPRINT.de}`);
    expect(en).toContain(`source_url: ${BLUEPRINT.en}`);
    expect(importLink('de')).toContain(encodeURIComponent(BLUEPRINT.de));
  });
});
