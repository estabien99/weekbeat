/** Short facts as chips; `open` ones (e.g. a muscle group not trained yet) are dashed, not only coloured. */
export function Chips({ items, label }: { items: { text: string; open?: boolean }[]; label?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className="chips" aria-label={label}>
      {items.map((c) => (
        <li key={c.text} className={c.open ? 'chip open' : 'chip'}>
          {c.text}
        </li>
      ))}
    </ul>
  );
}
