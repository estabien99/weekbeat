import { songLayers, type Journey, type JourneyProgress } from '../../../core/index.ts';

/** A ring per step in the colour of the instrument it brings, from the inside out: full when met, dashed for the current one. The text beside it says the same. */
export function JourneyRecord({ journey, progress }: { journey?: Journey; progress?: JourneyProgress }) {
  const steps = progress?.steps ?? [];
  const layers = journey ? songLayers(journey) : [];
  const gap = 30 / Math.max(steps.length, 1);
  return (
    <svg className="journey-record" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="record" cx="50" cy="50" r="49" />
      {steps.map((s, i) => (
        <circle
          key={s.step.id}
          className={`ring-note ${layers[i % layers.length]} ${s.state}`}
          cx="50"
          cy="50"
          r={15 + (i + 0.5) * gap}
          strokeWidth={s.state === 'done' ? gap * 0.68 : s.state === 'now' ? 2 : 1}
          strokeDasharray={s.state === 'now' ? '1 4' : undefined}
        />
      ))}
      <circle className="record-hole" cx="50" cy="50" r="8" />
    </svg>
  );
}
