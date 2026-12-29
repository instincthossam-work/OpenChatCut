import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOUND_EFFECTS, SOUND_GROUPS } from '../audio/soundLibrary';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';
import AR_SOUNDS from '../i18n/dict/ar/sounds-data';
import { ZH_DATA } from '../i18n/dict/zh';

const missingNames = SOUND_EFFECTS
  .map((sound) => sound.name)
  .filter((name) => !ZH_DATA[name]);

assert.deepEqual(
  missingNames,
  [],
  'every built-in sound effect must have a Chinese display name',
);

// Arabic-first: every sound needs an Arabic display name (data dictionary)
// and an Arabic + English description, or the Arabic UI shows English names
// and a raw Chinese tooltip (the desc is interpolated, never keyed, before).
const CJK = /[\u3400-\u9fff]/;
const missingArabicNames = SOUND_EFFECTS
  .map((sound) => sound.name)
  .filter((name) => !AR_SOUNDS[name] || CJK.test(AR_SOUNDS[name]!));
assert.deepEqual(missingArabicNames, [],
  'every built-in sound effect must have an Arabic display name');
const missingDescriptions = SOUND_EFFECTS
  .filter((sound) => !EN[sound.desc] || !AR[sound.desc] || CJK.test(AR[sound.desc]!))
  .map((sound) => sound.id);
assert.deepEqual(missingDescriptions, [],
  'every built-in sound description must be translated to English and Arabic');

const mismatchedGroupNames = SOUND_GROUPS
  .filter((group) => EN[group.name] !== group.nameEn)
  .map((group) => group.name);

assert.deepEqual(
  mismatchedGroupNames,
  [],
  'every sound group must have an English display name',
);

const browserSource = readFileSync(new URL('./SoundBrowser.tsx', import.meta.url), 'utf8');

assert.match(browserSource, /\{t\(g\.name\)\}/, 'sound group chips must render through the active locale');
assert.doesNotMatch(browserSource, /\{g\.name\}/, 'sound group chips must not render the Chinese data name directly');
assert.match(browserSource, /tData\(s\.name\)/, 'Chinese sound names must participate in search');
assert.match(browserSource, /desc: t\(sound\.desc\)/, 'sound row tooltip must localize the description, not interpolate raw Chinese');
assert.match(browserSource, /t\(s\.desc\)/, 'localized sound descriptions must participate in search');
assert.match(browserSource, /const displayName = tData\(sound\.name\)/, 'sound rows must derive a localized display name');
assert.match(browserSource, /cc-sound-name[^>]*>\{displayName\}/, 'sound rows must render the localized display name');
assert.match(browserSource, /tCount\('[^']*\{n\}[^']*', list\.length\)/, 'the footer must report the active search/category result count, in the count\'s own Arabic form');
assert.doesNotMatch(
  browserSource,
  /\{ n: SOUND_EFFECTS\.length \}/,
  'the filtered result footer must not keep reporting the full library size',
);

assert.match(
  browserSource,
  /function toAsset[\s\S]*?name: s\.name/,
  'adding a sound must preserve its canonical data name',
);
assert.match(
  browserSource,
  /setLibraryDrag\([\s\S]*?name: sound\.name/,
  'dragging a sound must preserve its canonical data name',
);

console.log(`sound-localization.verify: ${SOUND_EFFECTS.length} built-in sound names + descriptions localized (zh/en/ar) without mutating data`);
