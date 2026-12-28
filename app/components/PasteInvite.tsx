import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { inviteInText } from '../invite.ts';

/** An invitation from a chat: its link may open in the browser, where the installed app's plan is not. */
export function PasteInvite() {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const open = (e: FormEvent) => {
    e.preventDefault();
    const hash = inviteInText(text);
    if (hash) location.hash = hash;
    else setError(true);
  };
  return (
    <form className="card" onSubmit={open} noValidate aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t('meet.pasteTitle')}</h3>
      <div className="field">
        <label htmlFor={`${id}-text`}>{t('meet.pasteLabel')}</label>
        <textarea
          id={`${id}-text`}
          rows={2}
          value={text}
          aria-invalid={error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setError(false);
          }}
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="error">
            {t('meet.pasteError')}
          </p>
        )}
      </div>
      <div className="actions">
        <button type="submit" className="ghost">
          {t('meet.pasteOpen')}
        </button>
      </div>
    </form>
  );
}
