// IT dictionary assembly. Italian can fall back to English for entries that
// have not been translated yet, so contributors can land focused updates.
import backgroundRemoval from './backgroundRemoval';
import components from './components';
import captions from './captions';
import edgeTts from './edgeTts';
import localModels from './localModels';
import mcpGuide from './mcpGuide';
import media from './media';
import scriptToVideo from './scriptToVideo';
import settings from './settings';
import settingsExtra from './settingsExtra';
import topbar from './topbar';
import transcript from './transcript';

export const IT: Record<string, string> = Object.assign(
  {},
  scriptToVideo,
  captions, components, localModels, media, settings, settingsExtra, mcpGuide, topbar, transcript, edgeTts,
  backgroundRemoval,
);
