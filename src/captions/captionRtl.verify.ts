// RTL captions: direction detection, logical word order through pagination,
// right-to-left word flow + karaoke walk in the shared preview/export layer,
// whole words as single text runs (letters stay joined), and SRT bidi marks.
import assert from 'node:assert/strict';
import { createElement, type FC } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Thumbnail } from '@remotion/player';
import {
  detectTextDirection, directionalFlexEdge, resolveCaptionDirection, stripBidiControls, subtitleLineWithDirection,
} from './captionDirection';
import { CaptionsLayer } from './CaptionsLayer';
import { captionsToSrt } from './exportCaptions';
import { captionFlowStyle, captionDirectionalTextStyle } from './renderStyles';
import { mapCaptionStyle } from './styleMap';
import { captionStyleFor } from './styles';
import { parseSrt } from './srt';
import { joinCaptionWords, paginate, type CaptionsData } from './types';

// ── detection ──
assert.equal(detectTextDirection('أهلاً بيكم يا جماعة'), 'rtl');
assert.equal(detectTextDirection('Hello everyone'), 'ltr');
assert.equal(detectTextDirection('فيديو على TikTok'), 'rtl', 'an Arabic line with a Latin brand stays RTL');
assert.equal(detectTextDirection('שלום עולם'), 'rtl', 'Hebrew is RTL');
assert.equal(detectTextDirection('٣ خطوات'), 'rtl');
assert.equal(detectTextDirection('2024 ...'), 'ltr', 'no strong letters → LTR');
assert.equal(resolveCaptionDirection('ltr', [{ text: 'مرحبا' }]), 'ltr', 'explicit direction wins');
assert.equal(resolveCaptionDirection(undefined, [{ text: 'مرحبا' }, { text: 'بكم' }]), 'rtl');
assert.equal(directionalFlexEdge('right', 'rtl'), 'flex-start', 'right is the start edge in RTL');
assert.equal(directionalFlexEdge('left', 'rtl'), 'flex-end');
assert.equal(directionalFlexEdge('left', 'ltr'), 'flex-start');

// ── edit_captions style: direction is applied, no longer ignored ──
const mapped = mapCaptionStyle({ direction: 'RTL' }, 1920);
assert.equal(mapped.styleOverride.direction, 'rtl');
assert.deepEqual(mapped.ignored, []);
assert.equal(mapCaptionStyle({ direction: 'sideways' }, 1920).styleOverride.direction, undefined);

// ── styles: LTR output unchanged, RTL flips the flow and adds Cairo as fallback ──
const plain = captionStyleFor('plain');
assert.equal(captionFlowStyle(plain).direction, undefined, 'LTR flow stays byte-identical');
assert.deepEqual(captionDirectionalTextStyle(plain, 'ltr'), {});
assert.equal(captionFlowStyle(plain, 'rtl').direction, 'rtl');
assert.match(String(captionDirectionalTextStyle(plain, 'rtl').fontFamily), /^"Inter", Cairo, /);

// ── pagination keeps spoken order and prefers Arabic punctuation breaks ──
const spoken = 'أهلاً بيكم يا جماعة؟ النهارده هنتكلم عن إزاي تعمل فيديو قصير ناجح على تيك توك.'.split(' ');
const words = spoken.map((text, index) => ({ id: `w${index}`, text, start: index * 400, end: index * 400 + 350 }));
const pages = paginate(words, 'phrase', 6);
assert.deepEqual(pages.flatMap((page) => page.words.map((word) => word.text)), spoken, 'no word reordering');
assert.equal(pages[0]!.words.at(-1)!.text, 'جماعة؟', 'the Arabic question mark ends a page');
assert.equal(joinCaptionWords(pages[0]!.words), 'أهلاً بيكم يا جماعة؟', 'Arabic words join with spaces');

// ── shared preview/export layer: RTL flow, logical DOM order, karaoke walk ──
const captions: CaptionsData = {
  enabled: true, template: 'ar-karaoke', pacing: 'phrase', words: words.slice(0, 4), offsetFrames: 0,
};
// Remotion's Suspense boundary turns a server render error into an empty shell; surface it.
const renderAt = (frame: number, data: CaptionsData): string => {
  const errors: unknown[] = [];
  const Layer: FC = () => {
    try {
      return CaptionsLayer({ captions: data, items: [] });
    } catch (error) {
      errors.push(error);
      throw error;
    }
  };
  const html = renderToStaticMarkup(createElement(Thumbnail, {
    component: Layer, compositionWidth: 1080, compositionHeight: 1920, durationInFrames: 120, fps: 30,
    frameToDisplay: frame, inputProps: {},
  }));
  if (errors.length) throw errors[0];
  return html;
};
const highlight = captionStyleFor('ar-karaoke').highlightColor.toLowerCase();
const activeWord = (html: string): string | undefined => {
  for (const match of html.matchAll(/<span style="([^"]*)">([^<]*)<\/span>/g)) {
    if (/[\u0600-\u06FF]/.test(match[2]!) && match[1]!.toLowerCase().includes(`color:${highlight}`)) return match[2];
  }
  return undefined;
};
for (const [frame, expected] of [[3, 0], [15, 1], [27, 2], [39, 3]] as const) {
  const html = renderAt(frame, captions);
  assert.match(html, /direction:rtl/, 'the word flow is laid out right-to-left');
  // Each word is one text node in spoken order: the RTL flow places word 0 rightmost,
  // so the highlight walks right → left as the speech advances.
  const texts = [...html.matchAll(/<span style="[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]).filter((t) => /[\u0600-\u06FF]/.test(t!));
  assert.deepEqual(texts, spoken.slice(0, 4), `frame ${frame}: whole words in spoken order, no per-letter spans`);
  assert.equal(activeWord(html), spoken[expected], `frame ${frame}: word ${expected} is highlighted`);
}
const english = renderAt(3, { ...captions, words: [{ text: 'Hello', start: 0, end: 300 }, { text: 'world', start: 300, end: 600 }] });
assert.doesNotMatch(english, /direction:rtl/, 'LTR captions keep the legacy layout');
const bar = renderAt(15, { ...captions, template: 'ar-subtitle-bar' });
assert.match(bar, /direction:rtl/, 'whole-line captions are RTL too');
assert.match(bar, /Cairo/);

// ── SRT: RTL cues carry a leading RLM; imports drop bidi controls ──
assert.equal(subtitleLineWithDirection('مرحبا.'), '\u200Fمرحبا.');
assert.equal(subtitleLineWithDirection('Hello.'), 'Hello.');
assert.equal(stripBidiControls('\u200Fمرحبا\u202B'), 'مرحبا');
const srt = captionsToSrt(captions, [], 30);
assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,550\n\u200Fأهلاً بيكم يا جماعة؟\n$/);
assert.deepEqual(parseSrt(srt).map((cue) => cue.text), ['أهلاً بيكم يا جماعة؟']);

console.log('captionRtl.verify: RTL detection, word order, right-to-left highlight and SRT marks ok');
