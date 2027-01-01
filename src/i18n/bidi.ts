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

/** A name whose first letter belongs to a right-to-left script. */
const RTL_FIRST = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/**
 * The trailing "extension" of a file name: the last dot plus up to eight
 * characters. Anything longer is part of the name, not an extension.
 */
const EXTENSION = /^(.*)(\.[A-Za-z0-9]{1,8})$/;

/**
 * A file name, whose stem may be Arabic and whose extension is Latin.
 *
 * isolateAuto alone is not enough here: a trailing ".mp4" has no strong
 * character of its own, so the dot between the Arabic stem and the Latin
 * letters takes the paragraph direction and the name paints as "mp4.مثال"
 * with the dot on the wrong side of the extension. The stem keeps its own
 * direction and the extension is pinned left-to-right as one token, so an
 * Arabic name still reads right-to-left and its extension still reads ".mp4".
 */
export function isolateFileName(name: string): string {
  if (!name) return name;
  if (name.includes(FSI) || name.includes(LRI)) return name;
  const parts = EXTENSION.exec(name);
  if (!parts) return isolateAuto(name);
  const stem = parts[1] ?? '';
  // A Latin stem is already one left-to-right run: splitting it would push the
  // extension to the wrong end and paint "audio-track.m4a" as ".m4a audio-track".
  if (!RTL_FIRST.test(stem)) return isolateAuto(name);
  return `${isolateAuto(stem)}${isolateLtr(parts[2] ?? '')}`;
}
