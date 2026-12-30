import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { haPlans, syncHomeAssistant } from './homeAssistant.ts';

/** Several changes in a row (a new week) go out as one. */
const SETTLE_MS = 2000;

/** Keeps Home Assistant's list as the plan is (#318): after each change, and when the app comes back into view. */
export function useHomeAssistant(): void {
  const plans = useLiveQuery(
    async () => JSON.stringify((await haPlans(new Date())).map((p) => [p.state.id, p.reminders])),
    [],
  );
  useEffect(() => {
    if (!plans || plans === '[]') return;
    const timer = setTimeout(() => void syncHomeAssistant(new Date()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [plans]);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible') void syncHomeAssistant(new Date());
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);
}
