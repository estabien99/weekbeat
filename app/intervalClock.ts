/** Helpers for the clocks in workouts (#230): the time as text, a short tone, and a screen that stays on. */

/** Seconds as m:ss. */
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

let context: AudioContext | undefined;

/** Browsers allow sound only after a tap, so the start button makes the context. */
export function readySound(): void {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  void context.resume();
}

/** One short tone; a hard minute starts higher than an easy one. */
export function tone(high: boolean): void {
  if (!context) return;
  const at = context.currentTime;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.frequency.value = high ? 880 : 440;
  gain.gain.setValueAtTime(0.2, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
  osc.connect(gain).connect(context.destination);
  osc.start(at);
  osc.stop(at + 0.5);
}

/** Keeps the screen on until the returned function is called; does nothing where the browser can't. */
export function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | undefined;
  let over = false;
  const ask = () => {
    if (over || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(
      (l) => {
        if (over) void l.release();
        else lock = l;
      },
      () => undefined, // e.g. battery saver: the timer runs all the same
    );
  };
  ask();
  // The browser lets go of it whenever the page is hidden.
  document.addEventListener('visibilitychange', ask);
  return () => {
    over = true;
    document.removeEventListener('visibilitychange', ask);
    void lock?.release();
  };
}
