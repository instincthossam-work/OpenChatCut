// Caption writing direction. Arabic (and Hebrew, Syriac, Thaana, N'Ko) read
// right-to-left: the word flow must start at the right edge so the first
// spoken word — and the karaoke highlight that follows the speech — begins
// there, and trailing punctuation must sit at the line's left end. Words keep
// their logical (spoken) order everywhere; only the layout direction changes,
// and each word stays one text run so its letters keep joining.
import type { CSSProperties } from 'react';

export type CaptionDirection = 'ltr' | 'rtl';
/** Persisted style value: `auto` (or unset) detects from the caption text. */
export type CaptionDirectionSetting = 'auto' | CaptionDirection;

const LETTER = /\p{L}/u;
/** Strong right-to-left scripts: Hebrew … N'Ko, Arabic Extended, presentation forms. */
const RTL_LETTER = /[\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;
const BIDI_CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function isCaptionDirectionSetting(value: unknown): value is CaptionDirectionSetting {
  return value === 'auto' || value === 'ltr' || value === 'rtl';
}

/** Majority of strong letters decides: an Arabic line with one Latin brand name stays RTL. */
export function detectTextDirection(text: string): CaptionDirection {
  let rtl = 0;
  let ltr = 0;
  for (const character of text) {
    if (RTL_LETTER.test(character)) rtl += 1;
    else if (LETTER.test(character)) ltr += 1;
  }
  return rtl > 0 && rtl >= ltr ? 'rtl' : 'ltr';
}

/** Explicit `ltr` / `rtl` wins; `auto` or anything else detects from the words. */
export function resolveCaptionDirection(
  setting: unknown,
  words: readonly { text: string }[],
): CaptionDirection {
  if (setting === 'ltr' || setting === 'rtl') return setting;
  return detectTextDirection(words.map((word) => word.text).join(' '));
}

/** Physical alignment → flex edge in the resolved direction (flex-start is the right edge in RTL). */
export function directionalFlexEdge(
  align: 'left' | 'center' | 'right',
  direction: CaptionDirection,
): 'flex-start' | 'center' | 'flex-end' {
  if (align === 'center') return 'center';
  const start = direction === 'rtl' ? 'right' : 'left';
  return align === start ? 'flex-start' : 'flex-end';
}

/** Layout direction for one caption block; a no-op for LTR so legacy renders are unchanged. */
export function captionDirectionStyle(direction: CaptionDirection): CSSProperties {
  return direction === 'rtl' ? { direction: 'rtl', unicodeBidi: 'isolate' } : {};
}

/** Prefix an RTL subtitle line with RLM so plain-text players set an RTL paragraph (punctuation lands left). */
export function subtitleLineWithDirection(text: string): string {
  return detectTextDirection(text) === 'rtl' ? `\u200F${text}` : text;
}

/** Drop invisible bidi controls (RLM/LRM/embeddings/isolates) from imported subtitle text. */
export function stripBidiControls(text: string): string {
  return text.replace(BIDI_CONTROLS, '');
}
