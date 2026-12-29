// Single source of truth for user-facing file naming, shared by both hosts on
// purpose: the browser decides the name the user sees in the export dialog and
// the server writes that name to disk. Two copies of this rule would drift the
// moment either side gained a character class the other lacked.
const FORBIDDEN_FILE_NAME_CHARS = /[/\\:*?"<>|]+/g;

// Windows reserves these stems at every extension: "CON", "CON.mp4" and
// "con.tar.gz" all open the console device instead of creating a file.
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function replaceControlCharacters(value: string): string {
  return Array.from(value, (character) => {
    const codePoint = character.codePointAt(0);
    return codePoint !== undefined && codePoint < 32 ? '_' : character;
  }).join('');
}

/** Preserve Unicode while replacing characters forbidden by common filesystems. */
export function sanitizeFileName(value: string, fallback: string): string {
  const cleaned = replaceControlCharacters(value)
    .replace(FORBIDDEN_FILE_NAME_CHARS, '_')
    .trim();
  // Windows silently drops trailing dots and spaces, so a file we saved as
  // "clip." is on disk as "clip" and every later lookup by the name we reported
  // misses it. A name made only of dots stays as it is: the export destination
  // rejects "." and ".." itself, and the browser side expects to see them.
  const withoutTrailingDots = cleaned.replace(/[. ]+$/, '');
  const normalized = withoutTrailingDots.length > 0 ? withoutTrailingDots : cleaned;
  if (WINDOWS_RESERVED_NAME.test(normalized)) return `_${normalized}`;
  return normalized || fallback;
}
