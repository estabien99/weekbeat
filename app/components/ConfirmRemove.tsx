import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** "Really remove?" with focus on the question; the remove button is red, cancel is quiet. */
export function ConfirmRemove({ text, onYes, onNo }: { text: string; onYes: () => Promise<void>; onNo: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="confirm">
      <p ref={ref} tabIndex={-1}>
        {text}
      </p>
      <div className="actions">
        <button type="button" className="danger" onClick={() => void onYes()}>
          {t('common.removeConfirm')}
        </button>
        <button type="button" className="ghost" onClick={onNo}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
