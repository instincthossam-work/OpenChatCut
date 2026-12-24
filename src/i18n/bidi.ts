/**
 * Bidi isolation for left-to-right tokens that sit inside right-to-left UI text.
 *
 * A ratio such as "16:9" has no strong right-to-left character. Inside an Arabic
 * paragraph the neutral colon takes the paragraph direction, so the token paints
 * as "9:16" and the user reads the opposite canvas orientation. Wrapping the
 * token in U+2066 LEFT-TO-RIGHT ISOLATE … U+2069 POP DIRECTIONAL ISOLATE keeps
 * the digits and the colon in their written order while the surrounding Arabic
 * stays right-to-left. Both marks are zero-width, so they are safe in a label,
 * a select option or a tooltip.
 */
const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

/** An A:B ratio token, unless it is already isolated. */
const RATIO = /(?<!\u2066)(\d{1,3}:\d{1,3})(?!\u2069)/g;

export function isolateLtr(token: string): string {
  return token ? `${LRI}${token}${PDI}` : token;
}

/**
 * Isolate text whose own direction is unknown: a folder path, a file name, a
 * user's project title. FIRST STRONG ISOLATE lets the first strong character
 * decide, so an Arabic folder keeps its right-to-left reading inside an
 * Arabic sentence and a Latin one keeps its left-to-right order. Isolating such
 * text as LTR would be wrong: it would lay an Arabic name out as if it were
 * Latin.
 */
export function isolateAuto(text: string): string {
  return text ? `${FSI}${text}${PDI}` : text;
}

/** Isolate every A:B ratio in a translated label, keeping the label's own order. */
export function isolateRatios(label: string): string {
  return label.replace(RATIO, (ratio) => isolateLtr(ratio));
}
