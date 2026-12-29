import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getHousehold, type Lang, type Profile } from '../../core/index.ts';
import { cablePath } from '../cables.ts';
import { db } from '../db.ts';
import { loadJourneyData } from '../journeyData.ts';
import { ROWS, cablesOf, mixerOf, type Wire } from '../mixer.ts';
import { padText } from '../mixerText.ts';
import { usePathWorld } from '../practiceData.ts';
import { useDateText } from '../useDateText.ts';
import { JourneyNow } from './JourneyNow.tsx';

interface Cable {
  wire: Wire;
  d: string;
}

/**
 * The desk on top of "Entdecken": what the person does feeds what grows, that leads to their goals, and on the way
 * something new opens. A tap on a pad lights its cables and says the same in words.
 */
export function Mixer({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const id = useId();
  const [picked, setPicked] = useState<string>();
  const world = usePathWorld(profile);
  const data = useLiveQuery(
    async () => ({ ...(await loadJourneyData(profile.id)), gear: (await getHousehold(db))?.gear }),
    [profile.id],
  );
  if (!world || !data) return null;

  const mixer = mixerOf({ profile, today, world, runs: data.runs, sets: data.sets, gear: data.gear });
  const { pads, wires } = mixer;
  const pad = pads.find((p) => p.id === picked) ?? pads.find((p) => p.id === mixer.first)!;
  const { on, lit } = cablesOf(wires, pad.id);
  const text = (p: (typeof pads)[number]) => padText(p, { t, lang, dateText, profile, world, today });
  const shown = text(pad);
  const names = (ids: string[]) =>
    pads
      .filter((p) => ids.includes(p.id))
      .map((p) => text(p).title)
      .join(', ');
  const from = names(wires.filter((w) => w[1] === pad.id).map((w) => w[0]));
  const to = names(wires.filter((w) => w[0] === pad.id).map((w) => w[1]));
  // What the person learns has a card of its own, with the one thing to do about it.
  const learns = pad.kind === 'skill' || pad.kind === 'learn';

  return (
    <>
      <section className="card mixer" aria-labelledby={`${id}-title`}>
        <h3 id={`${id}-title`}>{t('mixer.title')}</h3>
        <p className="muted">{t('mixer.intro')}</p>
        <div className="mixer-lcd">
          <div role="status">
            <p className="mixer-name">{shown.title}</p>
            {shown.about && <p>{shown.about}</p>}
            {from && <p>{t('mixer.from', { names: from })}</p>}
            {to && <p>{t('mixer.to', { names: to })}</p>}
          </div>
          {shown.link && <a href={shown.link.href}>{shown.link.label}</a>}
        </div>
        <div className="mixer-desk">
          <Cables wires={wires} lit={lit} />
          {ROWS.map((row) => {
            const own = pads.filter((p) => p.row === row);
            return (
              own.length > 0 && (
                <div key={row} role="group" aria-labelledby={`${id}-${row}`} className="mixer-row">
                  <p id={`${id}-${row}`}>
                    <span>{t(`mixer.rows.${row}`)}</span>
                  </p>
                  <ul>
                    {own.map((p) => {
                      const { title, sub } = text(p);
                      const look =
                        p.kind === 'learn' || p.kind === 'aim' || p.kind === 'collect' || row === 'opens'
                          ? 'open'
                          : row === 'goals'
                            ? 'goal'
                            : '';
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            data-pad={p.id}
                            className={['mixer-pad', look, on.has(p.id) ? 'on' : ''].filter(Boolean).join(' ')}
                            aria-pressed={p.id === pad.id}
                            onClick={() => setPicked(p.id)}
                          >
                            <span>{title}</span>
                            {sub && <span className="mixer-sub">{sub}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )
            );
          })}
        </div>
      </section>
      {learns && <JourneyNow profile={profile} today={today} />}
    </>
  );
}

/** The cables between the pads, drawn where the pads really are: they wrap and grow with the text. */
function Cables({ wires, lit }: { wires: readonly Wire[]; lit: (wire: Wire) => boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const [cables, setCables] = useState<Cable[]>([]);
  const key = wires.map((w) => w.join('>')).join(' ');
  useLayoutEffect(() => {
    const desk = svg.current?.parentElement;
    if (!desk) return undefined;
    const draw = () => {
      const at = desk.getBoundingClientRect();
      const boxes = new Map(
        [...desk.querySelectorAll<HTMLElement>('[data-pad]')].map((e) => {
          const { left, right, top, bottom } = e.getBoundingClientRect();
          const box = { left: left - at.left, right: right - at.left, top: top - at.top, bottom: bottom - at.top };
          return [e.dataset.pad, box] as const;
        }),
      );
      setCables(
        key.split(' ').flatMap((k) => {
          const [a, b] = k.split('>') as [string, string];
          const [from, to] = [boxes.get(a), boxes.get(b)];
          return from && to ? [{ wire: [a, b] as const, d: cablePath(from, to, [...boxes.values()]) }] : [];
        }),
      );
    };
    const watch = new ResizeObserver(draw);
    watch.observe(desk);
    for (const e of desk.querySelectorAll('[data-pad]')) watch.observe(e);
    return () => watch.disconnect();
  }, [key]);
  const sorted = [...cables].sort((a, b) => Number(lit(a.wire)) - Number(lit(b.wire)));
  return (
    <svg ref={svg} aria-hidden="true">
      {sorted.map((c) => (
        <path key={c.wire.join('>')} d={c.d} className={lit(c.wire) ? 'lit' : undefined} />
      ))}
    </svg>
  );
}
