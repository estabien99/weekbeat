import type { TFunction } from 'i18next';
import { ValidationError } from '../core/index.ts';

/** What went wrong while saving, in the person's words where there are any. */
export const errorText = (t: TFunction, e: unknown): string =>
  e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e);
