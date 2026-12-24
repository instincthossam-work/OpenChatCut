// The URL a static route sees arrives percent-encoded and untrusted. Both the
// dist cover and the uploads route used to decode it inline, so a malformed
// escape (`/%E0%A4%A`, `/%ZZ`) threw a URIError inside the middleware: the
// router turned that into a 500 with an error body and a log line, when the
// only true answer is "this is not a path we serve".
//
// One decoder, one rule: a pathname that cannot be decoded is not a path.
export function decodeRequestPath(url: string | undefined): string | null {
  const raw = (url || '/').split('?')[0] || '/';
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** `/media/uploads/<name>` → `<name>`; the uploads route's only shape. */
export function uploadNameFromPath(pathname: string): string {
  return pathname.replace(/^\/+/, '');
}
