// Arabic motion-graphics pack: the built-in JSON must be valid UTF-8, match the
// Tpl shape, stay in sync with the installable motion-pack, and every template
// must pass the sandboxed host compile (validate → Babel → restricted eval) and
// render real frames through Remotion without throwing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, type FC } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Thumbnail } from '@remotion/player';
import { isLoadableFontFamily } from '../fonts/googleFontCatalog';
import { prepareTemplate, type MgComponent, type MgItem } from '../template-host';
import type { Tpl } from '../types';

const readUtf8Json = (rel: string): unknown => {
  const bytes = readFileSync(new URL(rel, import.meta.url));
  assert.notEqual(bytes[0], 0xef, `${rel} must not start with a BOM`);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  assert.ok(!text.includes('\uFFFD'), `${rel} contains replacement characters`);
  return JSON.parse(text);
};

const templates = readUtf8Json('../../assets/templates/arabic-motion-templates.json') as Tpl[];
const pack = readUtf8Json('../../assets/extensions/packs/motion-pack.json') as {
  id: string;
  items: Array<{ type: string; id: string; name: string; code: string; props?: Record<string, unknown> }>;
};

assert.equal(templates.length, 6);
assert.equal(pack.id, 'motion-pack');
assert.deepEqual(pack.items.map((item) => item.id), templates.map((tpl) => tpl.id), 'pack and built-in ids must match');
assert.equal(new Set(templates.map((tpl) => tpl.id)).size, templates.length, 'template ids must be unique');

const ARABIC = /[\u0600-\u06ff]/;
/** The two innermost opening tags around the first occurrence of `text`. */
const textTags = (html: string, text: string): string[] => {
  const at = html.indexOf(text);
  assert.ok(at >= 0, `rendered markup must contain ${text}`);
  return (html.slice(0, at).match(/<[a-z]+(?: [^>]*)?>/g) ?? []).slice(-2);
};
// Remotion's Suspense boundary turns a server render error into an empty
// client-fallback shell instead of throwing, so capture template errors directly.
const render = (component: MgComponent, tpl: Tpl, props: Record<string, unknown>, frame: number): string => {
  const errors: unknown[] = [];
  const Probe: FC<Record<string, unknown>> = (input) => {
    try {
      return component(input as { item: MgItem });
    } catch (error) {
      errors.push(error);
      throw error;
    }
  };
  const html = renderToStaticMarkup(createElement(Thumbnail, {
    component: Probe,
    compositionWidth: tpl.width,
    compositionHeight: tpl.height,
    durationInFrames: tpl.durationInFrames,
    fps: tpl.fps,
    frameToDisplay: frame,
    inputProps: { item: { props, width: tpl.width, height: tpl.height } },
  }));
  if (errors.length) throw errors[0];
  return html;
};

for (const tpl of templates) {
  const at = `template ${tpl.id}`;
  for (const key of ['id', 'name', 'category', 'description', 'code'] as const) {
    assert.equal(typeof tpl[key], 'string', `${at}: ${key} must be a string`);
  }
  for (const key of ['width', 'height', 'fps', 'durationInFrames'] as const) {
    assert.ok(Number.isInteger(tpl[key]) && tpl[key] > 0, `${at}: ${key} must be a positive integer`);
  }
  assert.ok(tpl.thumb === null || /^\/thumbnails\/[\w.-]+\.(?:jpg|png)$/.test(tpl.thumb), `${at}: thumb must be null or a /thumbnails/ path`);
  assert.ok(ARABIC.test(tpl.name) && ARABIC.test(tpl.description ?? ''), `${at}: name/description must carry Arabic text`);
  assert.equal(typeof tpl.props, 'object');
  assert.ok(Array.isArray(tpl.propSchema));
  for (const spec of tpl.propSchema) {
    assert.ok(spec.key in tpl.props, `${at}: propSchema key ${spec.key} missing from props`);
    assert.deepEqual(spec.defaultValue, tpl.props[spec.key], `${at}: ${spec.key} default must equal props`);
  }
  const packed = pack.items.find((item) => item.id === tpl.id);
  assert.equal(packed?.type, 'mg-template');
  assert.equal(packed?.code, tpl.code, `${at}: pack code drifted from the built-in template`);
  assert.deepEqual(packed?.props, tpl.props, `${at}: pack props drifted from the built-in template`);

  const component = await prepareTemplate(tpl.code);
  const frames = [0, Math.floor(tpl.durationInFrames / 2), tpl.durationInFrames - 1];
  const markup = frames.map((frame) => render(component, tpl, tpl.props, frame));
  for (const html of markup) {
    assert.ok(html.length > 500, `${at}: rendered markup is unexpectedly empty`);
    assert.ok(!html.includes('NaN'), `${at}: rendered NaN into styles`);
  }
  const arabicProp = Object.values(tpl.props).find((value) => typeof value === 'string' && ARABIC.test(value));
  if (typeof arabicProp === 'string') {
    assert.ok(markup[1].includes(arabicProp), `${at}: default Arabic text should render`);
  }
  assert.notEqual(markup[0], markup[1], `${at}: frame 0 and the middle frame should differ (animation)`);
  // Fallback path: an item with no props must still render.
  assert.ok(render(component, tpl, {}, frames[1]).length > 500, `${at}: empty props should fall back to defaults`);

  // Arabic rendering: the font must be one every render host has (bundled Cairo
  // first), and each Arabic string must take its base direction from its content
  // ("3 خطوات", "!" and «» stay on the RTL end) with no letter spacing (which
  // breaks letter joining).
  assert.ok(!/Almarai/.test(tpl.code), `${at}: Almarai is neither bundled nor loadable`);
  for (const family of tpl.code.matchAll(/fontFamily:\s*'([^']+)'/g)) {
    for (const face of family[1].split(',').map((name) => name.trim())) {
      assert.ok(isLoadableFontFamily(face), `${at}: font "${face}" is not available offline`);
    }
  }
  for (const [key, value] of Object.entries(tpl.props)) {
    if (typeof value !== 'string' || !ARABIC.test(value) || !markup[1].includes(value)) continue;
    assert.match(tpl.code, /fontFamily: 'Cairo, /, `${at}: Arabic text must prefer the bundled Cairo font`);
    const tags = textTags(markup[1], value);
    assert.ok(tags.some((tag) => tag.includes('unicode-bidi:plaintext')), `${at}: ${key} needs a content-derived base direction`);
    assert.ok(!tags.some((tag) => /letter-spacing:(?!0[;"])/.test(tag)), `${at}: ${key} must not be letter-spaced`);
  }
  for (const tag of markup[1].match(/<[a-z]+ [^>]*background-clip:text[^>]*>/g) ?? []) {
    assert.ok(!tag.includes('text-shadow'), `${at}: text-shadow on background-clip:text paints a box`);
    // The clipped gradient only paints inside the box; Arabic dots under the
    // baseline (the two dots of a final ي) vanish unless the box is padded.
    assert.match(tag, /padding:[^;"]*0\.35em/, `${at}: background-clip:text needs room for Arabic descenders`);
  }
}

// Digit-first Arabic must still lay out RTL (the "3" belongs on the right).
const kinetic = templates.find((tpl) => tpl.id === 'mg-kinetic-slam')!;
const kineticHtml = render(await prepareTemplate(kinetic.code), kinetic, { ...kinetic.props, subtext: '3 خطوات' }, 60);
assert.ok(textTags(kineticHtml, '3 خطوات').some((tag) => tag.includes('direction:rtl')), 'digit-first Arabic subtext must be RTL');
const kineticTags = textTags(kineticHtml, kinetic.props.headline as string);
assert.ok(!kineticTags.some((tag) => tag.includes('text-shadow')), 'the gradient headline must not inherit text-shadow');
// The breaking-news bar mirrors for Arabic (badge on the right, clipping at the
// sentence end) and keeps the LTR layout for Latin headlines.
const news = templates.find((tpl) => tpl.id === 'mg-breaking-news-bar')!;
const newsComponent = await prepareTemplate(news.code);
assert.match(render(newsComponent, news, news.props, 60), /direction:rtl;display:flex/);
assert.match(render(newsComponent, news, { ...news.props, headlineText: 'Markets rally on record day' }, 60), /direction:ltr;display:flex/);

// No wall-clock CSS animation: a CSS transition plays in real time, so headless
// frames would depend on render speed. All motion must come from useCurrentFrame.
for (const tpl of templates) {
  assert.doesNotMatch(tpl.code, /\btransition\s*:|\banimation\s*:|transition(?:Duration|Property|Delay)/, `${tpl.id}: CSS transitions/animations are not frame-driven`);
  const html = render(await prepareTemplate(tpl.code), tpl, tpl.props, Math.floor(tpl.durationInFrames / 2));
  assert.doesNotMatch(html, /[;"]transition:|[;"]animation:/, `${tpl.id}: rendered styles must not carry CSS transitions`);
}

// Cyber lower third mirrors for an Arabic name (anchored right, slides in from the
// right, neon edge + square corner on the left, beam grows leftwards); Latin keeps LTR.
const lowerThird = templates.find((tpl) => tpl.id === 'mg-cyber-lower-third')!;
const lowerThirdComponent = await prepareTemplate(lowerThird.code);
const ltArabic = render(lowerThirdComponent, lowerThird, lowerThird.props, 0);
const ltLatin = render(lowerThirdComponent, lowerThird, { ...lowerThird.props, nameText: 'Dr. Maya Chen', roleText: 'AI Researcher' }, 0);
assert.match(ltArabic, /justify-content:flex-end;direction:rtl/, 'Arabic lower third is laid out RTL (anchored right)');
assert.match(ltArabic, /transform:translateX\(100px\)/, 'Arabic lower third enters from the right');
assert.match(ltArabic, /border-right:1px solid[^;]*;[^"]*border-left:4px solid/, 'Arabic neon edge is on the left');
assert.match(ltArabic, /border-radius:0 12px 12px 12px/);
assert.match(ltArabic, /linear-gradient\(270deg, #06b6d4, transparent\)/, 'Arabic beam fades leftwards');
assert.match(ltLatin, /justify-content:flex-end;direction:ltr/);
assert.match(ltLatin, /transform:translateX\(-100px\)/, 'Latin lower third enters from the left');
assert.match(ltLatin, /border-right:4px solid[^;]*;[^"]*border-left:1px solid/, 'Latin neon edge stays on the right');
assert.match(ltLatin, /border-radius:12px 0 12px 12px/);
assert.match(ltLatin, /linear-gradient\(90deg, #06b6d4, transparent\)/);

// Subscribe bar: an Arabic channel reverses the row (avatar right … bell left) and
// right-aligns name + handle; a Latin channel keeps the LTR row, left-aligned.
const subscribe = templates.find((tpl) => tpl.id === 'mg-social-subscribe')!;
const subscribeComponent = await prepareTemplate(subscribe.code);
const subArabic = render(subscribeComponent, subscribe, subscribe.props, 90);
const subLatin = render(subscribeComponent, subscribe, { ...subscribe.props, channelName: 'Creator Studio', buttonText: 'Subscribe', subscribedText: 'Subscribed' }, 90);
assert.match(subArabic, /direction:rtl;display:flex;align-items:center;gap:24px[^"]*padding:14px 22px 14px 28px/, 'Arabic row runs right-to-left with mirrored padding');
assert.match(subLatin, /direction:ltr;display:flex;align-items:center;gap:24px[^"]*padding:14px 28px 14px 22px/);
for (const [html, text, align] of [
  [subArabic, subscribe.props.channelName as string, 'right'],
  [subArabic, subscribe.props.handleText as string, 'right'],
  [subLatin, 'Creator Studio', 'left'],
  [subLatin, subscribe.props.handleText as string, 'left'],
] as const) {
  assert.ok(textTags(html, text).some((tag) => tag.includes(`text-align:${align}`)), `${text} must align ${align}`);
}
// The avatar initial follows the channel name, the bell is last in DOM order:
// under direction:rtl that puts the avatar on the right edge and the bell on the left.
assert.ok(subArabic.indexOf('>ق<') < subArabic.indexOf('🔔'));

// Camcorder HUD: Arabic labels get the bundled Cairo before any system font.
const camcorder = templates.find((tpl) => tpl.id === 'mg-camcorder-hud')!;
const stack = /fontFamily: '([^']+)'/.exec(camcorder.code)![1].split(',').map((face) => face.trim());
const cairoAt = stack.indexOf('Cairo');
assert.ok(cairoAt >= 0 && stack.slice(0, cairoAt).every((face) => !/monospace|system-ui|sans-serif|Segoe UI|Arial/.test(face)), `camcorder font stack must put Cairo before system fonts: ${stack.join(', ')}`);
const camHtml = render(await prepareTemplate(camcorder.code), camcorder, { ...camcorder.props, recLabel: 'تسجيل', dateText: '٣٠ أكتوبر' }, 45);
assert.ok(camHtml.includes('تسجيل') && camHtml.includes('٣٠ أكتوبر'), 'Arabic HUD labels must render');

// Negative control: a throwing template must surface, or the loop above proves nothing.
const broken = await prepareTemplate('const Broken = ({ item }) => { throw new Error("boom"); };');
assert.throws(() => render(broken, templates[0], {}, 0), /boom/);

console.log(`arabic-motion-templates.verify: ${templates.length} templates compile and render (frames 0/mid/last)`);
