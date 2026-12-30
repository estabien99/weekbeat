import { isHookUrl, postHook, type HookMessage } from '../connectors/home-assistant/homeAssistant.ts';

/**
 * The script of `relay.html`, a page nobody sees (#318). The app's Content-Security-Policy names every host the app
 * may reach, and nobody's own Home Assistant can be on that list. So the app keeps its strict policy, and this page,
 * which holds no data and takes only Weekbeat webhook addresses, does the sending. See `app/homeAssistant.ts`.
 */
export interface RelayRequest {
  id: string;
  url: string;
  message: HookMessage;
}
export type RelayAnswer = { ready: true } | { id: string; ok: boolean };

const TIMEOUT_MS = 15_000;

if (window.parent !== window) {
  const answer = (a: RelayAnswer) => window.parent.postMessage(a, location.origin);
  window.addEventListener('message', (e: MessageEvent<Partial<RelayRequest> | null>) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const { id, url, message } = e.data ?? {};
    if (typeof id !== 'string' || !isHookUrl(url) || !message) return;
    postHook(url, message, fetch, AbortSignal.timeout(TIMEOUT_MS)).then(
      () => answer({ id, ok: true }),
      () => answer({ id, ok: false }),
    );
  });
  answer({ ready: true });
}
