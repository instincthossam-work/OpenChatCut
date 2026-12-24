// AR dictionary assembly. Arabic falls back to English for entries not yet
// translated (see dictRegistry), so contributors can land focused updates
// without the UI ever showing the Chinese key.
import audio from './audio';
import backgroundRemoval from './backgroundRemoval';
import captions from './captions';
import chat from './chat';
import components from './components';
import dashboard from './dashboard';
import edgeTts from './edgeTts';
import editor from './editor';
import exportPanel from './exportPanel';
import fx from './fx';
import generate from './generate';
import library from './library';
import media from './media';
import progress from './progress';
import review from './review';
import script from './script';
import scriptToVideo from './scriptToVideo';
import settings from './settings';
import studio from './studio';
import settingsExtra from './settingsExtra';
import timeline from './timeline';
import topbar from './topbar';
import transcript from './transcript';

export const AR: Record<string, string> = Object.assign(
  {},
  // first, so an existing namespace keeps its wording for a shared key
  scriptToVideo, studio, dashboard,
  audio, captions, chat, components, editor, exportPanel, fx, generate,
  library, media, progress, review, script, settings, settingsExtra, timeline, topbar, transcript, edgeTts,
  backgroundRemoval,
);
