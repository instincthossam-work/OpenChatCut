// AR dictionary assembly. Arabic is translated in stages and falls back to the
// English table for keys that have no Arabic entry yet (see dictRegistry.ts),
// so a partial update is always safe to land: add a module here once it is
// translated.
import captions from './captions';
import library from './library';
import editor from './editor';
import exportPanel from './exportPanel';
import media from './media';
import timeline from './timeline';
import topbar from './topbar';

export const AR: Record<string, string> = Object.assign(
  {},
  captions, editor, exportPanel, library, media, timeline, topbar,
);
