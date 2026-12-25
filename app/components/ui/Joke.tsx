/** A line just for fun; without one nothing is shown. */
export function Joke({ text }: { text: string | undefined }) {
  return text ? <p className="joke">{text}</p> : null;
}
