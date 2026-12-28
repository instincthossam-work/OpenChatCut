// Verify the free local motion-video route: request validation, filter
// shape, and a real ffmpeg render probed back (codec/dims/duration).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegBin, ffprobeBin } from '../media-binaries.ts';
import {
  MOTION_FPS, MOTION_FRAME_RATES, MOTION_INTENSITIES, buildMotionAss, escapeAssText,
  motionDimensions, motionFilter, motionSequenceFilter, motionTotalSeconds,
  parseMotionFrameRate, parseMotionIntensity,
  parseMotionVideoRequest, renderMotionSequence, renderMotionVideo,
} from './motion-video.ts';

// Validation: defaults + rejections (traversal, non-image, bad enums/range).
const ok = parseMotionVideoRequest({ src: '/media/uploads/hero.png' });
assert.deepEqual(ok, {
  src: '/media/uploads/hero.png',
  scenes: [{ src: '/media/uploads/hero.png', motion: 'zoom-in', durationSeconds: 5 }],
  audioSrc: undefined, musicSrc: undefined, musicVolume: 0.15, voiceVolume: 1,
  musicDucking: false, voiceNormalize: false, voiceSpeed: 'normal', voiceClarity: 'off', voiceTrimSilence: false, voiceCompression: 'off', voiceDenoise: 'off', voiceDeess: 'off', voiceWarmth: 'off', voiceBody: 'off',
  voiceBrightness: 'off', voiceSoftness: 'off', voiceGate: 'off', voiceReverb: 'off', voicePitch: 'off', voiceDelay: 'none', musicStart: 'start', musicSoftness: 'off', musicBass: 'off', musicMid: 'off', musicBrightness: 'off', musicWarmth: 'off', musicPresence: 'off', musicBody: 'off', musicWidth: 'off', musicFade: 'normal', musicNormalize: false, musicCompression: 'off', musicTempo: 'normal', musicPitch: 'off', musicReverb: 'off', musicDelay: 'none', musicDuckingStrength: 'normal', audioFade: false,
  durationSeconds: 5, motion: 'zoom-in', ratio: '9:16', quality: 'standard',
  captionSize: 'medium', captionPosition: 'bottom', captionBoxed: false,
  captionColor: 'white', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center', transition: 'fade', transitionSpeed: 'normal',
  logoSrc: undefined, logoPosition: 'top-right', logoSize: 'medium', logoOpacity: 1,
  clipFade: 'none', imageFit: 'crop', cropFocus: 'center', motionIntensity: 'normal', frameRate: 30,
  colorGrade: 'none', vignette: 'none', grain: 'none', progressBar: 'none', progressBarColor: 'orange', frameBorder: 'none', flipHorizontal: false, imageRotation: 0, imageTone: 'none', imageSharpness: 'none', imageDenoise: 'none', sceneCounter: false, brandText: '', hookText: '', ctaText: '',
  totalSeconds: 5,
});
// Multi-scene + audio: per-scene motion override, crossfade math.
const seq = parseMotionVideoRequest({
  scenes: [
    { src: '/media/uploads/a.png' },
    { src: '/media/uploads/b.jpg', motion: 'pan-left' },
    { src: '/media/uploads/c.webp' },
  ],
  audioSrc: '/media/uploads/voice.mp3',
  durationSeconds: 4, motion: 'zoom-out', ratio: '16:9',
});
assert.equal(seq.scenes.length, 3);
assert.equal(seq.scenes[0].motion, 'zoom-out');
assert.equal(seq.scenes[1].motion, 'pan-left');
assert.equal(seq.totalSeconds, 11); // 3*4 - 2*0.5 crossfades
assert.equal(motionTotalSeconds(1, 7), 7);
// Per-scene durations: own seconds win, others inherit the request default.
const varied = parseMotionVideoRequest({
  scenes: [
    { src: '/media/uploads/a.png', durationSeconds: 2 },
    { src: '/media/uploads/b.png' },
    { src: '/media/uploads/c.png', durationSeconds: 6 },
  ],
  durationSeconds: 4,
});
assert.deepEqual(varied.scenes.map((sc) => sc.durationSeconds), [2, 4, 6]);
assert.equal(varied.totalSeconds, 11); // 2+4+6 - 2*0.5
assert.equal(motionTotalSeconds([2, 4, 6]), 11);

// Captions: parsed per scene (trimmed, empty dropped), shorthand caption,
// overlong rejected.
const cap = parseMotionVideoRequest({
  scenes: [
    { src: '/media/uploads/a.png', caption: '  ده أول مشهد  ' },
    { src: '/media/uploads/b.png', caption: '   ' },
  ],
});
assert.equal(cap.scenes[0].caption, 'ده أول مشهد');
assert.equal(cap.scenes[1].caption, undefined);
assert.equal(
  parseMotionVideoRequest({ src: '/media/uploads/a.png', caption: 'سطر واحد' }).scenes[0].caption,
  'سطر واحد');
assert.throws(() => parseMotionVideoRequest({
  src: '/media/uploads/a.png', caption: 'x'.repeat(281),
}));

// ASS track: crossfade-midpoint timing, override-tag escaping, null when empty.
const ass = buildMotionAss({
  captions: ['ده أول مشهد', undefined, '{\\pos(0,0)}سطر\nتاني'],
  ratio: '9:16', sceneSeconds: [2, 2, 2],
});
assert.ok(ass && ass.includes('PlayResX: 720') && ass.includes('PlayResY: 1280'));
assert.ok(ass.includes('Dialogue: 0,0:00:00.00,0:00:01.75,Caption,,0,0,0,,ده أول مشهد'), ass);
assert.ok(ass.includes('Dialogue: 0,0:00:03.25,0:00:05.00,Caption,,0,0,0,,pos(0,0)سطر\\Nتاني'), ass);
assert.equal(buildMotionAss({ captions: [undefined, '  '], ratio: '9:16', sceneSeconds: [2, 2] }), null);
assert.equal(escapeAssText('a{b}\\c'), 'abc');
const assVaried = buildMotionAss({ captions: ['أول', 'تاني'], ratio: '9:16', sceneSeconds: [2, 4] });
assert.ok(assVaried && assVaried.includes('Dialogue: 0,0:00:00.00,0:00:01.75,Caption,,0,0,0,,أول'), assVaried);
assert.ok(assVaried && assVaried.includes('Dialogue: 0,0:00:01.75,0:00:05.50,Caption,,0,0,0,,تاني'), assVaried);
// Caption style: parsed, defaults reproduce the original look, ASS
// size/alignment/box follow the choice.
const styled = parseMotionVideoRequest({
  src: '/media/uploads/a.png', caption: 'عنوان',
  captionSize: 'large', captionPosition: 'top', captionBoxed: true,
  captionColor: 'yellow',
});
assert.equal(styled.captionSize, 'large');
assert.equal(styled.captionPosition, 'top');
assert.equal(styled.captionBoxed, true);
assert.equal(styled.captionColor, 'yellow');
const assDefault = buildMotionAss({ captions: ['سطر'], ratio: '9:16', sceneSeconds: [3] });
assert.ok(assDefault?.includes('Style: Caption,Cairo,50,'), assDefault); // 720*0.07
assert.ok(assDefault?.includes(',1,4,0,2,43,43,115,1'), assDefault);
const assStyled = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionSize: 'large', captionPosition: 'top', captionBoxed: true,
});
assert.ok(assStyled?.includes('Style: Caption,Cairo,65,'), assStyled); // 720*0.09
assert.ok(assStyled?.includes('&H00000000,&H80000000,-1,0,0,0,100,100,0,0,3,8,0,8,43,43,115,1'), assStyled);
const assMiddle = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionSize: 'small', captionPosition: 'middle',
});
assert.ok(assMiddle?.includes('Style: Caption,Cairo,36,'), assMiddle); // 720*0.05
assert.ok(assMiddle?.includes(',1,3,0,5,43,43,0,1'), assMiddle);
// Caption colour presets: ASS primary (BGR) + outline flip for navy.
const assYellow = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionColor: 'yellow',
});
assert.ok(assYellow?.includes(',50,&H0000E6FF,&H000000FF,&H00000000,'), assYellow);
const assNavyBoxed = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionColor: 'navy', captionBoxed: true,
});
assert.ok(assNavyBoxed?.includes(',50,&H003A1F0B,&H000000FF,&H00FFFFFF,'), assNavyBoxed);
assert.ok(assDefault?.includes(',50,&H00FFFFFF,&H000000FF,&H00000000,'), assDefault);
// Caption outline: parsed (default normal), normal ASS byte-identical
// to the original, light/strong scale the font-derived outline width
// (720 wide medium, font 50: plain base 4 -> 2/4/7, boxed base 6 ->
// 3/6/11 where the outline width is the box padding).
for (const captionOutline of ['light', 'normal', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionOutline,
  }).captionOutline, captionOutline);
}
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionOutline: 'normal',
}), assDefault, 'normal outline equals the original ASS');
const assOutlineLight = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionOutline: 'light',
});
assert.ok(assOutlineLight?.includes(',1,2,0,2,43,43,115,1'), assOutlineLight);
const assOutlineStrong = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionOutline: 'strong',
});
assert.ok(assOutlineStrong?.includes(',1,7,0,2,43,43,115,1'), assOutlineStrong);
for (const [captionOutline, outline] of [
  ['light', 3], ['normal', 6], ['strong', 11],
] as const) {
  const assBoxedOutline = buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
    captionBoxed: true, captionOutline,
  });
  assert.ok(assBoxedOutline?.includes(`,3,${outline},0,2,43,43,115,1`),
    `${captionOutline} boxed outline ${outline}: ${assBoxedOutline}`);
}
// Outline strength touches the caption style only: counter, brand,
// hook and CTA keep their original outline widths under strong.
const assStrongAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionOutline: 'strong', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assStrongAll?.includes(',3,9,0,7,29,29,38,1'), 'counter outline unchanged');
assert.ok(assStrongAll?.includes(',1,4,0,8,43,43,38,1'), 'brand outline unchanged');
assert.ok(assStrongAll?.includes(',3,13,0,5,58,58,0,1'), 'hook outline unchanged');
assert.ok(assStrongAll?.includes(',3,12,0,2,58,58,230,1'), 'CTA outline unchanged');
// Caption shadow: parsed (default none), none ASS byte-identical to
// the original, light/strong depth scales with font size (720 wide:
// medium font 50 -> 0/2/4, small 36 -> 0/1/3, large 65 -> 0/3/5).
for (const captionShadow of ['none', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionShadow,
  }).captionShadow, captionShadow);
}
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionShadow: 'none',
}), assDefault, 'no shadow equals the original ASS');
const assShadowLight = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionShadow: 'light',
});
assert.ok(assShadowLight?.includes(',1,4,2,2,43,43,115,1'), assShadowLight);
const assShadowStrong = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionShadow: 'strong',
});
assert.ok(assShadowStrong?.includes(',1,4,4,2,43,43,115,1'), assShadowStrong);
for (const [captionSize, light, strong] of [
  ['small', 1, 3], ['large', 3, 5],
] as const) {
  for (const [captionShadow, depth] of [['light', light], ['strong', strong]] as const) {
    const assSized = buildMotionAss({
      captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
      captionSize, captionShadow,
    });
    assert.ok(assSized?.includes(`,${depth},2,43,43,115,1`),
      `${captionSize} ${captionShadow} shadow ${depth}: ${assSized}`);
  }
}
// Boxed captions keep the shadow (of the box); outline stays padding.
const assBoxedShadow = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionBoxed: true, captionShadow: 'strong',
});
assert.ok(assBoxedShadow?.includes(',3,6,4,2,43,43,115,1'), assBoxedShadow);
// Shadow touches the caption style only: counter, brand, hook and CTA
// keep Shadow 0 under strong.
const assShadowAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionShadow: 'strong', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assShadowAll?.includes(',1,4,4,2,43,43,115,1'), 'caption shadow strong');
assert.ok(assShadowAll?.includes(',3,9,0,7,29,29,38,1'), 'counter shadow unchanged');
assert.ok(assShadowAll?.includes(',1,4,0,8,43,43,38,1'), 'brand shadow unchanged');
assert.ok(assShadowAll?.includes(',3,13,0,5,58,58,0,1'), 'hook shadow unchanged');
assert.ok(assShadowAll?.includes(',3,12,0,2,58,58,230,1'), 'CTA shadow unchanged');
// Caption box opacity: parsed (default solid), solid boxed ASS
// byte-identical to the original boxed style, semi/faint ride
// OutlineColour's alpha byte (&H80/&HC0), plain captions ignore it,
// navy flips to a translucent white box, other boxes stay opaque.
for (const captionBoxOpacity of ['solid', 'semi', 'faint'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionBoxOpacity,
  }).captionBoxOpacity, captionBoxOpacity);
}
const assBoxedDefault = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionBoxed: true,
});
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionBoxed: true, captionBoxOpacity: 'solid',
}), assBoxedDefault, 'solid box equals the original boxed ASS');
assert.ok(assBoxedDefault?.includes('&H00FFFFFF,&H000000FF,&H00000000,&H80000000'),
  assBoxedDefault);
for (const [captionBoxOpacity, alpha] of [['semi', '80'], ['faint', 'C0']] as const) {
  const assBoxOpacity = buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
    captionBoxed: true, captionBoxOpacity,
  });
  assert.ok(assBoxOpacity?.includes(
    `&H00FFFFFF,&H000000FF,&H${alpha}000000,&H80000000`),
    `${captionBoxOpacity} box alpha ${alpha}: ${assBoxOpacity}`);
  assert.equal(buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionBoxOpacity,
  }), assDefault, `${captionBoxOpacity} without box equals the original ASS`);
}
const assNavySemi = buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionBoxed: true, captionColor: 'navy', captionBoxOpacity: 'semi',
});
assert.ok(assNavySemi?.includes('&H003A1F0B,&H000000FF,&H80FFFFFF,&H80000000'),
  assNavySemi);
const assBoxOpacityAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionBoxed: true, captionBoxOpacity: 'faint', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assBoxOpacityAll?.includes('Style: SceneCounter,Cairo,32,&H00FFFFFF,&H000000FF,&H00000000'),
  'counter box stays opaque');
assert.ok(assBoxOpacityAll?.includes('Style: HookText,Cairo,61,&H00FFFFFF,&H000000FF,&H00000000'),
  'hook box stays opaque');
assert.ok(assBoxOpacityAll?.includes('Style: CtaText,Cairo,47,&H00FFFFFF,&H000000FF,&H001A7AFF'),
  'CTA box stays opaque');
// Caption lift: parsed (default normal), normal ASS byte-identical,
// raised/high scale MarginV (115 -> 207/323 at 9:16), top lifts too,
// middle ignores it, other styles keep their margins.
for (const captionLift of ['normal', 'raised', 'high'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionLift,
  }).captionLift, captionLift);
}
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionLift: 'normal',
}), assDefault, 'normal lift equals the original ASS');
for (const [captionLift, marginV] of [['raised', 207], ['high', 323]] as const) {
  const assLift = buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionLift,
  });
  assert.ok(assLift?.includes(`,1,4,0,2,43,43,${marginV},1`),
    `${captionLift} marginV ${marginV}: ${assLift}`);
}
assert.ok(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionPosition: 'top', captionLift: 'raised',
})?.includes(',1,4,0,8,43,43,207,1'), 'top captions lift from the top edge');
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionPosition: 'middle', captionLift: 'high',
}), buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
  captionPosition: 'middle',
}), 'middle captions ignore lift');
const assLiftAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionLift: 'high', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assLiftAll?.includes(',3,9,0,7,29,29,38,1'), 'counter margin unchanged by lift');
assert.ok(assLiftAll?.includes(',3,12,0,2,58,58,230,1'), 'CTA margin unchanged by lift');
// Caption width: parsed (default normal), normal ASS byte-identical,
// narrow/wide scale side margins (43 -> 101/22 at 720 wide), other
// styles keep their margins.
for (const captionWidth of ['normal', 'narrow', 'wide'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionWidth,
  }).captionWidth, captionWidth);
}
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionWidth: 'normal',
}), assDefault, 'normal width equals the original ASS');
for (const [captionWidth, marginH] of [['narrow', 101], ['wide', 22]] as const) {
  const assWidth = buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionWidth,
  });
  assert.ok(assWidth?.includes(`,1,4,0,2,${marginH},${marginH},115,1`),
    `${captionWidth} marginH ${marginH}: ${assWidth}`);
}
const assWidthAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionWidth: 'narrow', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assWidthAll?.includes(',3,9,0,7,29,29,38,1'), 'counter margin unchanged by width');
assert.ok(assWidthAll?.includes(',3,12,0,2,58,58,230,1'), 'CTA margin unchanged by width');
// Caption alignment: parsed (default center), center ASS byte-identical,
// left/right pick the ASS alignment code for the vertical position
// (bottom 1/3, middle 4/6, top 7/9), other styles keep alignment.
for (const captionAlign of ['center', 'right', 'left'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', captionAlign,
  }).captionAlign, captionAlign);
}
assert.equal(buildMotionAss({
  captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], captionAlign: 'center',
}), assDefault, 'center alignment equals the original ASS');
for (const [captionPosition, captionAlign, code, marginV] of [
  ['bottom', 'left', 1, 115], ['bottom', 'right', 3, 115],
  ['middle', 'left', 4, 0], ['middle', 'right', 6, 0],
  ['top', 'left', 7, 115], ['top', 'right', 9, 115],
] as const) {
  const assAlign = buildMotionAss({
    captions: ['سطر'], ratio: '9:16', sceneSeconds: [3],
    captionPosition, captionAlign,
  });
  assert.ok(assAlign?.includes(`,1,4,0,${code},43,43,${marginV},1`),
    `${captionPosition}/${captionAlign} alignment ${code}: ${assAlign}`);
}
const assAlignAll = buildMotionAss({
  captions: ['سطر', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2],
  captionAlign: 'right', sceneCounter: true,
  brandText: '@premiumai.store', hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assAlignAll?.includes(',3,9,0,7,29,29,38,1'), 'counter alignment unchanged');
assert.ok(assAlignAll?.includes(',3,12,0,2,58,58,230,1'), 'CTA alignment unchanged');
// Scene counter: parsed, burns 1/2 + 2/2 on caption timing even with no
// captions at all, and off keeps the ASS byte-identical (no extra style).
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', sceneCounter: true,
}).sceneCounter, true);
const assCounter = buildMotionAss({
  captions: [undefined, undefined], ratio: '9:16', sceneSeconds: [2, 2],
  sceneCounter: true,
});
assert.ok(assCounter?.includes('Style: SceneCounter,Cairo,32,'), assCounter); // 720*0.045
assert.ok(assCounter?.includes(',3,9,0,7,29,29,38,1'), assCounter);
assert.ok(assCounter?.includes('Dialogue: 1,0:00:00.00,0:00:01.75,SceneCounter,,0,0,0,,1/2'), assCounter);
assert.ok(assCounter?.includes('Dialogue: 1,0:00:01.75,0:00:03.50,SceneCounter,,0,0,0,,2/2'), assCounter);
assert.equal(buildMotionAss({ captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], sceneCounter: false }),
  assDefault, 'counter off equals the original ASS');
assert.ok(!assDefault?.includes('SceneCounter'), 'no counter style by default');
// Brand text: parsed (whitespace collapsed), burns one top-center event
// for the whole clip even with no captions, empty keeps ASS identical.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', brandText: '  @premiumai.store\n ',
}).brandText, '@premiumai.store');
const assBrand = buildMotionAss({
  captions: [undefined, undefined], ratio: '9:16', sceneSeconds: [2, 2],
  brandText: '@premiumai.store',
});
assert.ok(assBrand?.includes('Style: BrandText,Cairo,29,'), assBrand); // 720*0.04
assert.ok(assBrand?.includes(',1,4,0,8,43,43,38,1'), assBrand);
assert.ok(assBrand?.includes('Dialogue: 1,0:00:00.00,0:00:03.50,BrandText,,0,0,0,,@premiumai.store'), assBrand);
assert.equal(buildMotionAss({ captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], brandText: '  ' }),
  assDefault, 'empty brand text equals the original ASS');
assert.ok(!assDefault?.includes('BrandText'), 'no brand style by default');
// Hook title: parsed (whitespace collapsed), burns large centered over
// the first scene only (ends at the crossfade midpoint), empty = original.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', hookText: '  مش حساب\nهيتقفل  ',
}).hookText, 'مش حساب هيتقفل');
const assHook = buildMotionAss({
  captions: [undefined, undefined], ratio: '9:16', sceneSeconds: [2, 2],
  hookText: 'مش حساب هيتقفل',
});
assert.ok(assHook?.includes('Style: HookText,Cairo,61,'), assHook); // 720*0.085
assert.ok(assHook?.includes(',3,13,0,5,58,58,0,1'), assHook);
assert.ok(assHook?.includes('Dialogue: 2,0:00:00.00,0:00:01.75,HookText,,0,0,0,,مش حساب هيتقفل'), assHook);
assert.equal(buildMotionAss({ captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], hookText: '  ' }),
  assDefault, 'empty hook text equals the original ASS');
assert.ok(!assDefault?.includes('HookText'), 'no hook style by default');
// CTA: parsed (whitespace collapsed), burns orange-boxed above captions
// over the last scene only (from crossfade midpoint), empty = original.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', ctaText: '  تابعنا\nوابعتلنا واتساب  ',
}).ctaText, 'تابعنا وابعتلنا واتساب');
const assCta = buildMotionAss({
  captions: [undefined, undefined], ratio: '9:16', sceneSeconds: [2, 2],
  ctaText: 'تابعنا وابعتلنا واتساب',
});
assert.ok(assCta?.includes('Style: CtaText,Cairo,47,'), assCta); // 720*0.065
assert.ok(assCta?.includes('&H001A7AFF'), assCta); // orange box
assert.ok(assCta?.includes(',3,12,0,2,58,58,230,1'), assCta); // 1280*0.18
assert.ok(assCta?.includes('Dialogue: 2,0:00:01.75,0:00:03.50,CtaText,,0,0,0,,تابعنا وابعتلنا واتساب'), assCta);
// Single scene: second half only, so it never fights the hook.
const assCtaSingle = buildMotionAss({
  captions: [undefined], ratio: '9:16', sceneSeconds: [4],
  ctaText: 'تابعنا',
});
assert.ok(assCtaSingle?.includes('Dialogue: 2,0:00:02.00,0:00:04.00,CtaText'), assCtaSingle);
assert.equal(buildMotionAss({ captions: ['سطر'], ratio: '9:16', sceneSeconds: [3], ctaText: '  ' }),
  assDefault, 'empty CTA equals the original ASS');
assert.ok(!assDefault?.includes('CtaText'), 'no CTA style by default');

for (const bad of [
  { src: '/media/uploads/../secret.png' },
  { src: 'https://example.com/x.png' },
  { src: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', durationSeconds: 0 },
  { src: '/media/uploads/hero.png', durationSeconds: 31 },
  { src: '/media/uploads/hero.png', motion: 'spin' },
  { src: '/media/uploads/hero.png', ratio: '4:3' },
  { scenes: [] },
  { scenes: Array.from({ length: 13 }, (_, i) => ({ src: `/media/uploads/s${i}.png` })) },
  { scenes: [{ src: '/media/uploads/a.png' }, { src: '/media/uploads/b.mp4' }] },
  { scenes: [{ src: '/media/uploads/a.png', motion: 'spin' }] },
  { scenes: [{ src: '/media/uploads/a.png', durationSeconds: 0 }] },
  { scenes: [{ src: '/media/uploads/a.png', durationSeconds: 31 }] },
  { src: '/media/uploads/hero.png', audioSrc: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', audioSrc: '/media/uploads/../secret.mp3' },
  { src: '/media/uploads/hero.png', musicSrc: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', musicVolume: 2 },
  { src: '/media/uploads/hero.png', musicVolume: -0.1 },
  { src: '/media/uploads/hero.png', voiceVolume: 1.6 },
  { src: '/media/uploads/hero.png', voiceVolume: -0.1 },
  { src: '/media/uploads/hero.png', musicDucking: 'yes' },
  { src: '/media/uploads/hero.png', voiceNormalize: 'yes' },
  { src: '/media/uploads/hero.png', voiceSpeed: 'warp' },
  { src: '/media/uploads/hero.png', voiceClarity: 'studio' },
  { src: '/media/uploads/hero.png', voiceTrimSilence: 'yes' },
  { src: '/media/uploads/hero.png', voiceCompression: 'studio' },
  { src: '/media/uploads/hero.png', voiceDenoise: 'studio' },
  { src: '/media/uploads/hero.png', voiceDeess: 'studio' },
  { src: '/media/uploads/hero.png', voiceWarmth: 'studio' },
  { src: '/media/uploads/hero.png', voiceBody: 'full' },
  { src: '/media/uploads/hero.png', voiceBrightness: 'sparkly' },
  { src: '/media/uploads/hero.png', voiceSoftness: 'muffled' },
  { src: '/media/uploads/hero.png', voiceGate: 'studio' },
  { src: '/media/uploads/hero.png', voiceReverb: 'studio' },
  { src: '/media/uploads/hero.png', voicePitch: 'chipmunk' },
  { src: '/media/uploads/hero.png', voiceDelay: 'later' },
  { src: '/media/uploads/hero.png', musicStart: 'chorus' },
  { src: '/media/uploads/hero.png', musicSoftness: 'muffled' },
  { src: '/media/uploads/hero.png', musicBass: 'boomy' },
  { src: '/media/uploads/hero.png', musicMid: 'scooped' },
  { src: '/media/uploads/hero.png', musicBrightness: 'sparkly' },
  { src: '/media/uploads/hero.png', musicWarmth: 'boomy' },
  { src: '/media/uploads/hero.png', musicPresence: 'forward' },
  { src: '/media/uploads/hero.png', musicBody: 'full' },
  { src: '/media/uploads/hero.png', musicWidth: 'wide' },
  { src: '/media/uploads/hero.png', musicFade: 'slow' },
  { src: '/media/uploads/hero.png', musicNormalize: 'yes' },
  { src: '/media/uploads/hero.png', musicCompression: 'squashed' },
  { src: '/media/uploads/hero.png', musicTempo: 'warp' },
  { src: '/media/uploads/hero.png', musicPitch: 'chipmunk' },
  { src: '/media/uploads/hero.png', musicReverb: 'cathedral' },
  { src: '/media/uploads/hero.png', musicDelay: 'later' },
  { src: '/media/uploads/hero.png', musicDuckingStrength: 'crushed' },
  { src: '/media/uploads/hero.png', audioFade: 'yes' },
  { src: '/media/uploads/hero.png', captionSize: 'huge' },
  { src: '/media/uploads/hero.png', captionPosition: 'sideways' },
  { src: '/media/uploads/hero.png', captionBoxed: 'yes' },
  { src: '/media/uploads/hero.png', captionColor: 'pink' },
  { src: '/media/uploads/hero.png', captionOutline: 'huge' },
  { src: '/media/uploads/hero.png', captionShadow: 'huge' },
  { src: '/media/uploads/hero.png', captionBoxOpacity: 'glass' },
  { src: '/media/uploads/hero.png', captionLift: 'sky' },
  { src: '/media/uploads/hero.png', captionWidth: 'huge' },
  { src: '/media/uploads/hero.png', captionAlign: 'diagonal' },
  { src: '/media/uploads/hero.png', transition: 'spin' },
  { src: '/media/uploads/hero.png', transitionSpeed: 'warp' },
  { src: '/media/uploads/hero.png', logoSrc: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', logoSrc: '/media/uploads/../secret.png' },
  { src: '/media/uploads/hero.png', logoPosition: 'center' },
  { src: '/media/uploads/hero.png', logoSize: 'huge' },
  { src: '/media/uploads/hero.png', logoOpacity: 2 },
  { src: '/media/uploads/hero.png', quality: '4k' },
  { src: '/media/uploads/hero.png', clipFade: 'pink' },
  { src: '/media/uploads/hero.png', imageFit: 'stretch' },
  { src: '/media/uploads/hero.png', cropFocus: 'diagonal' },
  { src: '/media/uploads/hero.png', colorGrade: 'sepia' },
  { src: '/media/uploads/hero.png', vignette: 'cinema' },
  { src: '/media/uploads/hero.png', grain: 'retro' },
  { src: '/media/uploads/hero.png', progressBar: 'side' },
  { src: '/media/uploads/hero.png', progressBarColor: 'pink' },
  { src: '/media/uploads/hero.png', frameBorder: 'gold' },
  { src: '/media/uploads/hero.png', flipHorizontal: 'yes' },
  { src: '/media/uploads/hero.png', imageRotation: 45 },
  { src: '/media/uploads/hero.png', imageRotation: 'sideways' },
  { src: '/media/uploads/hero.png', imageTone: 'neon' },
  { src: '/media/uploads/hero.png', imageSharpness: 'crisp' },
  { src: '/media/uploads/hero.png', imageDenoise: 'clean' },
  { src: '/media/uploads/hero.png', sceneCounter: 'yes' },
  { src: '/media/uploads/hero.png', brandText: 42 },
  { src: '/media/uploads/hero.png', brandText: 'x'.repeat(61) },
  { src: '/media/uploads/hero.png', hookText: 42 },
  { src: '/media/uploads/hero.png', hookText: 'x'.repeat(81) },
  { src: '/media/uploads/hero.png', ctaText: 42 },
  { src: '/media/uploads/hero.png', ctaText: 'x'.repeat(81) },
  { src: '/media/uploads/hero.png', motionIntensity: 'warp' },
  { src: '/media/uploads/hero.png', frameRate: 25 },
  { src: '/media/uploads/hero.png', frameRate: 'fast' },
  { // 12 scenes x 30s blows the whole-clip cap
    scenes: Array.from({ length: 12 }, (_, i) => ({ src: `/media/uploads/s${i}.png` })),
    durationSeconds: 30,
  },
]) assert.throws(() => parseMotionVideoRequest(bad), undefined, JSON.stringify(bad));

// Background music: parsed + volume default/override.
const mus = parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3',
  musicSrc: '/media/uploads/bed.mp3', musicVolume: 0.2,
});
assert.equal(mus.musicSrc, '/media/uploads/bed.mp3');
assert.equal(mus.musicVolume, 0.2);
assert.equal(mus.voiceVolume, 1, 'voice volume defaults to as-recorded');
const boosted = parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceVolume: 1.5,
});
assert.equal(boosted.voiceVolume, 1.5);
const musFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicVolume: 0.2,
});
assert.ok(musFilter.includes('[2:a]') && musFilter.includes('volume=0.200'));
assert.ok(musFilter.includes('afade=t=in') && musFilter.includes('afade=t=out:st=3.000'));
assert.ok(musFilter.includes('amix=inputs=2') && musFilter.includes('[aout]'));
const musOnly = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true,
});
assert.ok(musOnly.includes('[1:a]') && musOnly.includes('[music]anull[aout]'));
// Voice gain lands on the voice chain with and without music under it.
const voiceOnly = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceVolume: 1.5,
});
assert.ok(voiceOnly.includes('volume=1.500[aout]'), voiceOnly);
const voiceUnderMusic = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicVolume: 0.2, voiceVolume: 0.5,
});
assert.ok(voiceUnderMusic.includes('volume=0.500[voice]'), voiceUnderMusic);
// Music ducking: parsed, sidechain chain only when asked and both
// tracks exist; without it the mix is the original constant bed.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3',
  musicSrc: '/media/uploads/bed.mp3', musicDucking: true,
}).musicDucking, true);
const duckFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicVolume: 0.5, musicDucking: true,
});
assert.ok(duckFilter.includes('asplit=2[voice][voicekey]'), duckFilter);
assert.ok(duckFilter.includes('[music][voicekey]sidechaincompress='), duckFilter);
assert.ok(duckFilter.includes('[voice][ducked]amix=inputs=2'), duckFilter);
assert.ok(!musFilter.includes('sidechaincompress'), 'no ducking by default');
const duckNoVoice = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicDucking: true,
});
assert.ok(!duckNoVoice.includes('sidechaincompress')
  && duckNoVoice.includes('[music]anull[aout]'), duckNoVoice);
// Voice loudness evening: parsed, loudnorm sits on the voice chain
// (alone and under music, before the manual gain), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3',
  voiceNormalize: true,
}).voiceNormalize, true);
const normOnly = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceNormalize: true,
});
assert.ok(normOnly.includes('loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100,apad'), normOnly);
assert.ok(normOnly.includes('volume=1.000[aout]'), normOnly);
const normUnderMusic = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, voiceNormalize: true, musicDucking: true,
});
assert.ok(normUnderMusic.includes('loudnorm=') && normUnderMusic.includes('sidechaincompress'),
  normUnderMusic);
assert.ok(!voiceOnly.includes('loudnorm'), 'no loudnorm by default');
// Voice speed: parsed for every preset, atempo on the voice chain
// before loudnorm/padding, normal adds no filter at all.
for (const voiceSpeed of ['slow', 'normal', 'fast', 'faster'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceSpeed,
  }).voiceSpeed, voiceSpeed);
}
const speedFast = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceSpeed: 'faster', voiceNormalize: true,
});
assert.ok(speedFast.includes('aresample=44100,atempo=1.300,loudnorm='), speedFast);
const speedNormal = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceSpeed: 'normal',
});
assert.ok(!speedNormal.includes('atempo'), 'normal speed adds no filter');
assert.equal(speedNormal, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'normal speed filter byte-identical to default');
// Voice clarity: parsed for every preset, cleanup first on the voice
// chain (before atempo/loudnorm), off adds no filter at all.
for (const voiceClarity of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceClarity,
  }).voiceClarity, voiceClarity);
}
const clarityStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceClarity: 'strong', voiceSpeed: 'faster', voiceNormalize: true,
});
assert.ok(clarityStrong.includes(
  'aresample=44100,highpass=f=120,equalizer=f=3500:t=q:w=1:g=5,afftdn=nf=-25,atempo=1.300,loudnorm='),
  clarityStrong);
const clarityLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceClarity: 'light',
});
assert.ok(clarityLight.includes('aresample=44100,highpass=f=80,equalizer=f=3500:t=q:w=1:g=3,apad'),
  clarityLight);
assert.ok(!clarityLight.includes('afftdn'), 'light clarity does not denoise');
const clarityOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceClarity: 'off',
});
assert.equal(clarityOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'off clarity filter byte-identical to default');
// Voice silence trim: parsed as a boolean, silenceremove both ways
// after clarity and before atempo/loudnorm, off adds no filter.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3',
  voiceTrimSilence: true,
}).voiceTrimSilence, true);
const trimOn = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceClarity: 'light', voiceTrimSilence: true,
  voiceSpeed: 'faster', voiceNormalize: true,
});
assert.ok(trimOn.includes(
  'equalizer=f=3500:t=q:w=1:g=3,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,'
  + 'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,'
  + 'atempo=1.300,loudnorm='), trimOn);
const trimOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceTrimSilence: false,
});
assert.ok(!trimOff.includes('silenceremove'), 'trim off adds no filter');
assert.equal(trimOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'trim off filter byte-identical to default');
// Voice compression: parsed for every preset, acompressor after
// clarity/trim and before atempo/loudnorm, off adds no filter.
for (const voiceCompression of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceCompression,
  }).voiceCompression, voiceCompression);
}
const compressionStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceTrimSilence: true, voiceCompression: 'strong',
  voiceSpeed: 'faster', voiceNormalize: true,
});
assert.ok(compressionStrong.includes(
  'areverse,acompressor=threshold=0.063:ratio=6:attack=10:release=200:makeup=4,alimiter=limit=0.95,atempo=1.300,loudnorm='),
  compressionStrong);
const compressionLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceCompression: 'light',
});
assert.ok(compressionLight.includes(
  'aresample=44100,acompressor=threshold=0.125:ratio=3:attack=20:release=250:makeup=2,alimiter=limit=0.95,apad'),
  compressionLight);
const compressionOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceCompression: 'off',
});
assert.ok(!compressionOff.includes('acompressor'), 'compression off adds no filter');
assert.equal(compressionOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'compression off filter byte-identical to default');
// Voice denoise: parsed for every preset, afftdn first on the voice
// chain (before clarity/trim/compression), off adds no filter.
for (const voiceDenoise of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceDenoise,
  }).voiceDenoise, voiceDenoise);
}
const denoiseStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDenoise: 'strong', voiceClarity: 'light',
  voiceTrimSilence: true, voiceCompression: 'light',
});
assert.ok(denoiseStrong.includes(
  'aresample=44100,afftdn=nr=24:nf=-30,highpass=f=80,'
  + 'equalizer=f=3500:t=q:w=1:g=3,silenceremove='),
  denoiseStrong);
const denoiseLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDenoise: 'light',
});
assert.ok(denoiseLight.includes('aresample=44100,afftdn=nr=18:nf=-35,apad'),
  denoiseLight);
const denoiseOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDenoise: 'off',
});
assert.ok(!denoiseOff.includes('afftdn'), 'denoise off adds no filter');
assert.equal(denoiseOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'denoise off filter byte-identical to default');
// Voice de-ess: parsed for every preset, deesser after clarity and
// before trim/compression, off adds no filter.
for (const voiceDeess of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceDeess,
  }).voiceDeess, voiceDeess);
}
const deessStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDeess: 'strong', voiceClarity: 'light',
  voiceTrimSilence: true, voiceCompression: 'light',
});
assert.ok(deessStrong.includes(
  'equalizer=f=3500:t=q:w=1:g=3,deesser=i=0.4:m=0.5,silenceremove='),
  deessStrong);
const deessLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDeess: 'light',
});
assert.ok(deessLight.includes('aresample=44100,deesser=i=0.25:m=0.3,apad'),
  deessLight);
const deessOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDeess: 'off',
});
assert.ok(!deessOff.includes('deesser'), 'de-ess off adds no filter');
assert.equal(deessOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'de-ess off filter byte-identical to default');
// Voice warmth: parsed for every preset, bass shelf after de-ess
// and before trim/compression, off adds no filter.
for (const voiceWarmth of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceWarmth,
  }).voiceWarmth, voiceWarmth);
}
const warmthStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceWarmth: 'strong', voiceDeess: 'light',
  voiceTrimSilence: true, voiceCompression: 'light',
});
assert.ok(warmthStrong.includes(
  'deesser=i=0.25:m=0.3,bass=g=6:f=200:w=0.5,silenceremove='),
  warmthStrong);
const warmthLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceWarmth: 'light',
});
assert.ok(warmthLight.includes('aresample=44100,bass=g=3:f=200:w=0.5,apad'),
  warmthLight);
const warmthOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceWarmth: 'off',
});
assert.ok(!warmthOff.includes('bass='), 'warmth off adds no filter');
assert.equal(warmthOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'warmth off filter byte-identical to default');
// Voice body: parsed for every preset, 400Hz peaking lift after
// warmth and before the gate, off adds no filter.
for (const voiceBody of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceBody,
  }).voiceBody, voiceBody);
}
const vBodyStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceWarmth: 'strong', voiceBody: 'strong', voiceGate: 'light',
});
assert.ok(vBodyStrong.includes(
  'bass=g=6:f=200:w=0.5,equalizer=f=400:t=q:w=0.8:g=6,agate='),
  vBodyStrong);
const vBodyLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBody: 'light',
});
assert.ok(vBodyLight.includes('aresample=44100,equalizer=f=400:t=q:w=0.8:g=3,apad'),
  vBodyLight);
const vBodyOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBody: 'off',
});
assert.ok(!vBodyOff.includes('equalizer='), 'voice body off adds no filter');
assert.equal(vBodyOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'voice body off filter byte-identical to default');
// Voice brightness: parsed for every preset, 8kHz treble shelf
// after body and before the gate, off adds no filter.
for (const voiceBrightness of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceBrightness,
  }).voiceBrightness, voiceBrightness);
}
const vBrightStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBody: 'strong', voiceBrightness: 'strong', voiceGate: 'light',
});
assert.ok(vBrightStrong.includes(
  'equalizer=f=400:t=q:w=0.8:g=6,treble=g=6:f=8000:w=0.5,agate='),
  vBrightStrong);
const vBrightLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBrightness: 'light',
});
assert.ok(vBrightLight.includes('aresample=44100,treble=g=3:f=8000:w=0.5,apad'),
  vBrightLight);
const vBrightOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBrightness: 'off',
});
assert.ok(!vBrightOff.includes('treble='), 'voice brightness off adds no filter');
assert.equal(vBrightOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'voice brightness off filter byte-identical to default');
// Voice softness: parsed for every preset, lowpass after brightness
// and before the gate, off adds no filter.
for (const voiceSoftness of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceSoftness,
  }).voiceSoftness, voiceSoftness);
}
const vSoftStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceBrightness: 'strong', voiceSoftness: 'strong', voiceGate: 'light',
});
assert.ok(vSoftStrong.includes(
  'treble=g=6:f=8000:w=0.5,lowpass=f=6000,agate='),
  vSoftStrong);
const vSoftLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceSoftness: 'light',
});
assert.ok(vSoftLight.includes('aresample=44100,lowpass=f=9000,apad'),
  vSoftLight);
const vSoftOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceSoftness: 'off',
});
assert.ok(!vSoftOff.includes('lowpass'), 'voice softness off adds no filter');
assert.equal(vSoftOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'voice softness off filter byte-identical to default');
// Voice noise gate: parsed for every preset, agate after warmth
// and before trim/compression, off adds no filter.
for (const voiceGate of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceGate,
  }).voiceGate, voiceGate);
}
const gateStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceWarmth: 'light', voiceGate: 'strong',
  voiceTrimSilence: true, voiceCompression: 'light',
});
assert.ok(gateStrong.includes(
  'bass=g=3:f=200:w=0.5,agate=threshold=0.04:range=0.02:ratio=8:attack=5:release=200,silenceremove='),
  gateStrong);
const gateLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceGate: 'light',
});
assert.ok(gateLight.includes(
  'aresample=44100,agate=threshold=0.025:range=0.15:ratio=4:attack=5:release=200,apad'),
  gateLight);
const gateOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceGate: 'off',
});
assert.ok(!gateOff.includes('agate='), 'gate off adds no filter');
assert.equal(gateOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'gate off filter byte-identical to default');
// Voice reverb: parsed for every preset, aecho taps after
// gate/trim/compression and before speed/loudnorm, off adds none.
for (const voiceReverb of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceReverb,
  }).voiceReverb, voiceReverb);
}
const reverbStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceGate: 'light', voiceCompression: 'light',
  voiceReverb: 'strong', voiceSpeed: 'fast',
});
assert.ok(reverbStrong.includes(
  'aecho=1:1:50|110|190|290:0.32|0.22|0.14|0.07,alimiter=limit=0.95,atempo='),
  reverbStrong);
const reverbLight = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceReverb: 'light',
});
assert.ok(reverbLight.includes(
  'aresample=44100,aecho=1:1:40|90|150:0.18|0.10|0.05,alimiter=limit=0.95,apad'),
  reverbLight);
const reverbOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceReverb: 'off',
});
assert.ok(!reverbOff.includes('aecho='), 'reverb off adds no filter');
assert.equal(reverbOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'reverb off filter byte-identical to default');
// Voice pitch: parsed for every preset, asetrate+inverse atempo after
// reverb and before speed, off adds none (length unchanged).
for (const voicePitch of ['off', 'lower', 'deep', 'higher'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voicePitch,
  }).voicePitch, voicePitch);
}
const pitchDeep = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceReverb: 'light', voicePitch: 'deep', voiceSpeed: 'fast',
});
assert.ok(pitchDeep.includes(
  'alimiter=limit=0.95,asetrate=35002,aresample=44100,atempo=1.259921,atempo='),
  pitchDeep);
const pitchHigher = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voicePitch: 'higher',
});
assert.ok(pitchHigher.includes(
  'aresample=44100,asetrate=49501,aresample=44100,atempo=0.890899,apad'),
  pitchHigher);
const pitchOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voicePitch: 'off',
});
assert.ok(!pitchOff.includes('asetrate='), 'pitch off adds no filter');
assert.equal(pitchOff, motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16', hasAudio: true,
}), 'pitch off filter byte-identical to default');
// Voice delay: parsed for every preset, adelay on the voice chain
// after loudnorm and before padding, none adds no filter at all.
for (const voiceDelay of ['none', 'half', 'one', 'two'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3', voiceDelay,
  }).voiceDelay, voiceDelay);
}
const delayOne = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDelay: 'one', voiceNormalize: true,
});
assert.ok(delayOne.includes('aresample=44100,adelay=1000:all=1,apad')
  || delayOne.includes('adelay=1000:all=1,apad'), delayOne);
assert.ok(delayOne.indexOf('loudnorm=') < delayOne.indexOf('adelay='),
  'delay after loudnorm so silence never skews measurement');
const delayNone = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, voiceDelay: 'none',
});
assert.ok(!delayNone.includes('adelay'), 'no delay adds no filter');
assert.equal(delayNone, speedNormal, 'no-delay filter byte-identical to default');
// Music start: parsed for every preset, skip trims the intro then
// aloops the remainder (loop never replays the intro) with an apad
// guard, start adds no filter at all.
for (const musicStart of ['start', 'skip5', 'skip15', 'skip30'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicStart,
  }).musicStart, musicStart);
}
const skipFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicStart: 'skip15', musicDucking: true,
});
assert.ok(skipFilter.includes(
  'aresample=44100,atrim=start=15.000,asetpts=N/SR/TB,aloop=loop=-1:size=2147483647,apad,atrim=0:4.000'),
  skipFilter);
assert.ok(skipFilter.includes('sidechaincompress'), 'skip works under ducking');
const startFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'start',
});
assert.ok(!startFilter.includes('aloop'), 'from-the-start adds no filter');
assert.equal(startFilter, musOnly, 'from-the-start filter byte-identical to default');
// Music softness: parsed for every preset, lowpass lands on the music
// chain after the trim head and before gain/fades (also with a skipped
// intro and under ducking), off adds no filter at all.
for (const musicSoftness of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicSoftness,
  }).musicSoftness, musicSoftness);
}
const softStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicSoftness: 'strong', musicDucking: true,
});
assert.ok(softStrong.includes(
  'asetpts=N/SR/TB,lowpass=f=5000,volume=0.150,afade=t=in'),
  softStrong);
assert.ok(softStrong.includes('sidechaincompress'), 'softness works under ducking');
const softSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicSoftness: 'light',
});
assert.ok(softSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,lowpass=f=10000,volume='),
  softSkip);
const softOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicSoftness: 'off',
});
assert.ok(!softOff.includes('lowpass'), 'softness off adds no filter');
assert.equal(softOff, musOnly, 'softness off filter byte-identical to default');
// Music bass cut: parsed for every preset, highpass lands on the music
// chain after the trim head and before gain/fades (also with a skipped
// intro, softness and under ducking), off adds no filter at all.
for (const musicBass of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicBass,
  }).musicBass, musicBass);
}
const bassStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicBass: 'strong', musicSoftness: 'strong', musicDucking: true,
});
assert.ok(bassStrong.includes(
  'asetpts=N/SR/TB,highpass=f=200,lowpass=f=5000,volume=0.150,afade=t=in'),
  bassStrong);
assert.ok(bassStrong.includes('sidechaincompress'), 'bass cut works under ducking');
const bassSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicBass: 'light',
});
assert.ok(bassSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,highpass=f=90,volume='),
  bassSkip);
const bassOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicBass: 'off',
});
assert.ok(!bassOff.includes('highpass'), 'bass cut off adds no filter');
assert.equal(bassOff, musOnly, 'bass cut off filter byte-identical to default');
// Music voice space: parsed for every preset, peaking dip lands on the
// music chain after the bass cut and before softness/gain/fades (also
// with a skipped intro and under ducking), off adds no filter at all.
for (const musicMid of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicMid,
  }).musicMid, musicMid);
}
const midStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicMid: 'strong', musicBass: 'strong', musicSoftness: 'strong', musicDucking: true,
});
assert.ok(midStrong.includes(
  'asetpts=N/SR/TB,highpass=f=200,equalizer=f=2500:t=q:w=0.8:g=-8,lowpass=f=5000,volume=0.150,afade=t=in'),
  midStrong);
assert.ok(midStrong.includes('sidechaincompress'), 'voice space works under ducking');
const midSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicMid: 'light',
});
assert.ok(midSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,equalizer=f=2500:t=q:w=0.8:g=-4,volume='),
  midSkip);
const midOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicMid: 'off',
});
assert.ok(!midOff.includes('equalizer'), 'voice space off adds no filter');
assert.equal(midOff, musOnly, 'voice space off filter byte-identical to default');
// Music brightness: parsed for every preset, treble shelf lands on
// the music chain after the voice-space dip and before softness/
// gain/fades (also with a skipped intro and under ducking), off
// adds no filter at all.
for (const musicBrightness of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicBrightness,
  }).musicBrightness, musicBrightness);
}
const brightStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicBrightness: 'strong', musicMid: 'strong', musicSoftness: 'strong', musicDucking: true,
});
assert.ok(brightStrong.includes(
  'equalizer=f=2500:t=q:w=0.8:g=-8,treble=g=6:f=6000:w=0.5,lowpass=f=5000,volume=0.150,afade=t=in'),
  brightStrong);
assert.ok(brightStrong.includes('sidechaincompress'), 'brightness works under ducking');
const brightSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicBrightness: 'light',
});
assert.ok(brightSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,treble=g=3:f=6000:w=0.5,volume='),
  brightSkip);
const brightOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicBrightness: 'off',
});
assert.ok(!brightOff.includes('treble='), 'brightness off adds no filter');
assert.equal(brightOff, musOnly, 'brightness off filter byte-identical to default');
// Music warmth: parsed for every preset, bass shelf lands on the
// music chain before the bass-cut highpass and gain/fades (also
// with a skipped intro and under ducking), off adds no filter.
for (const musicWarmth of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicWarmth,
  }).musicWarmth, musicWarmth);
}
const warmStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicWarmth: 'strong', musicBass: 'strong', musicDucking: true,
});
assert.ok(warmStrong.includes(
  'bass=g=6:f=150:w=0.5,highpass=f=200,volume=0.150,afade=t=in'),
  warmStrong);
assert.ok(warmStrong.includes('sidechaincompress'), 'warmth works under ducking');
const warmSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicWarmth: 'light',
});
assert.ok(warmSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,bass=g=3:f=150:w=0.5,volume='),
  warmSkip);
const warmOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicWarmth: 'off',
});
assert.ok(!warmOff.includes('bass='), 'warmth off adds no filter');
assert.equal(warmOff, musOnly, 'warmth off filter byte-identical to default');
// Music presence: parsed for every preset, peaking lift lands on
// the music chain after the voice-space dip and before gain/fades
// (also with a skipped intro and under ducking), off adds nothing.
for (const musicPresence of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicPresence,
  }).musicPresence, musicPresence);
}
const presStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicPresence: 'strong', musicMid: 'strong', musicDucking: true,
});
assert.ok(presStrong.includes(
  'equalizer=f=2500:t=q:w=0.8:g=-8,equalizer=f=2500:t=q:w=0.8:g=6,volume=0.150,afade=t=in'),
  presStrong);
assert.ok(presStrong.includes('sidechaincompress'), 'presence works under ducking');
const presSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicPresence: 'light',
});
assert.ok(presSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,equalizer=f=2500:t=q:w=0.8:g=3,volume='),
  presSkip);
const presOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicPresence: 'off',
});
assert.ok(!presOff.includes('equalizer='), 'presence off adds no filter');
assert.equal(presOff, musOnly, 'presence off filter byte-identical to default');
// Music body: parsed for every preset, 400Hz peaking lift lands on
// the music chain after the presence lift and before gain/fades
// (also with a skipped intro and under ducking), off adds nothing.
for (const musicBody of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicBody,
  }).musicBody, musicBody);
}
const bodyStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicBody: 'strong', musicPresence: 'strong', musicDucking: true,
});
assert.ok(bodyStrong.includes(
  'equalizer=f=2500:t=q:w=0.8:g=6,equalizer=f=400:t=q:w=0.8:g=6,volume=0.150,afade=t=in'),
  bodyStrong);
assert.ok(bodyStrong.includes('sidechaincompress'), 'body works under ducking');
const bodySkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicBody: 'light',
});
assert.ok(bodySkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,equalizer=f=400:t=q:w=0.8:g=3,volume='),
  bodySkip);
const bodyOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicBody: 'off',
});
assert.ok(!bodyOff.includes('equalizer='), 'body off adds no filter');
assert.equal(bodyOff, musOnly, 'body off filter byte-identical to default');
// Music stereo width: parsed for every preset, crossfeed pan lands on
// the music chain after the tone shaping and before gain/fades (also
// with a skipped intro and under ducking), off adds no filter at all.
for (const musicWidth of ['off', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicWidth,
  }).musicWidth, musicWidth);
}
const widthStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicWidth: 'strong', musicMid: 'strong', musicDucking: true,
});
assert.ok(widthStrong.includes(
  'equalizer=f=2500:t=q:w=0.8:g=-8,aformat=channel_layouts=stereo,pan=stereo|c0=0.6*c0+0.4*c1|c1=0.4*c0+0.6*c1,volume=0.150,afade=t=in'),
  widthStrong);
assert.ok(widthStrong.includes('sidechaincompress'), 'stereo width works under ducking');
const widthSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicWidth: 'light',
});
assert.ok(widthSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:4.000,asetpts=N/SR/TB,aformat=channel_layouts=stereo,pan=stereo|c0=0.75*c0+0.25*c1|c1=0.25*c0+0.75*c1,volume='),
  widthSkip);
const widthOff = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicWidth: 'off',
});
assert.ok(!widthOff.includes('pan=stereo'), 'stereo width off adds no filter');
assert.equal(widthOff, musOnly, 'stereo width off filter byte-identical to default');
// Music fade length: parsed for every preset, the afade pair on the
// music chain follows the preset (none omits it, long caps at half
// the clip), and normal is byte-identical to the default chain.
for (const musicFade of ['none', 'short', 'normal', 'long'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3', musicFade,
  }).musicFade, musicFade);
}
const fadeNone = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicFade: 'none',
});
assert.ok(!fadeNone.includes('afade'), 'music fade none adds no afade');
assert.ok(fadeNone.includes('volume=0.150[music]'), fadeNone);
const fadeShort = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicFade: 'short', musicDucking: true,
});
assert.ok(fadeShort.includes('volume=0.150,afade=t=in:st=0:d=0.300,afade=t=out:st=3.700:d=0.300[music]'),
  fadeShort);
assert.ok(fadeShort.includes('sidechaincompress'), 'short music fade works under ducking');
const fadeLong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicStart: 'skip5', musicFade: 'long',
});
assert.ok(fadeLong.includes('afade=t=in:st=0:d=2.000,afade=t=out:st=2.000:d=2.000[music]'),
  fadeLong);
const fadeNormal = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicFade: 'normal',
});
assert.equal(fadeNormal, musOnly, 'normal music fade byte-identical to default');
// Music loudness evening: parsed, loudnorm lands on the music chain
// before the gain (also under ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicNormalize: true,
}).musicNormalize, true);
const musicNorm = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicNormalize: true, musicDucking: true,
});
assert.ok(musicNorm.includes('loudnorm=I=-23:TP=-2:LRA=11,aresample=44100,volume=0.150'),
  musicNorm);
assert.ok(musicNorm.includes('sidechaincompress'), 'music normalize works under ducking');
assert.ok(!musOnly.includes('loudnorm'), 'music normalize off adds no loudnorm');
// Music compression: parsed, acompressor lands on the music chain
// before loudnorm/gain (also under ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicCompression: 'strong',
}).musicCompression, 'strong');
const musicComp = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicCompression: 'strong',
  musicNormalize: true, musicDucking: true,
});
assert.ok(musicComp.includes(
  'acompressor=threshold=0.125:ratio=4:attack=10:release=250:makeup=2.5,alimiter=limit=0.95,loudnorm='),
  musicComp);
assert.ok(musicComp.includes('sidechaincompress'), 'music compression works under ducking');
assert.ok(!musOnly.includes('acompressor=threshold=0.125'),
  'music compression off adds no compressor');
// Music tempo: parsed, atempo lands right after a head that trims
// total*factor source seconds so the bed still spans the clip
// (also with a skipped intro and under ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicTempo: 'fastest',
}).musicTempo, 'fastest');
const musicTempoFast = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicTempo: 'fastest', musicDucking: true,
});
assert.ok(musicTempoFast.includes('atrim=0:5.000,asetpts=N/SR/TB,atempo=1.25,'),
  musicTempoFast);
assert.ok(musicTempoFast.includes('sidechaincompress'), 'music tempo works under ducking');
const musicTempoSkip = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, musicTempo: 'slower', musicStart: 'skip15',
});
assert.ok(musicTempoSkip.includes('aloop=loop=-1:size=2147483647,apad,atrim=0:3.600,asetpts=N/SR/TB,atempo=0.9,'),
  musicTempoSkip);
assert.ok(!musOnly.includes('atempo'), 'music tempo normal adds no atempo');
assert.ok(musOnly.includes('atrim=0:4.000'), 'music tempo normal keeps the original trim');
// Music pitch: parsed, asetrate chain lands after tempo and before
// tone shaping (also under ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicPitch: 'deep',
}).musicPitch, 'deep');
const musicPitchDeep = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicPitch: 'deep', musicDucking: true,
});
assert.ok(musicPitchDeep.includes('asetrate=35002,aresample=44100,atempo=1.259921,'),
  musicPitchDeep);
assert.ok(musicPitchDeep.includes('sidechaincompress'), 'music pitch works under ducking');
assert.ok(!musOnly.includes('asetrate'), 'music pitch off adds no asetrate');
// Music reverb: parsed, aecho chain lands after pitch and before
// tone shaping (also under ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicReverb: 'strong',
}).musicReverb, 'strong');
const musicReverbStrong = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicReverb: 'strong', musicDucking: true,
});
assert.ok(musicReverbStrong.includes('aecho=1:1:70|150|260|400:0.30|0.20|0.12|0.06,alimiter=limit=0.95,'),
  musicReverbStrong);
assert.ok(musicReverbStrong.includes('sidechaincompress'), 'music reverb works under ducking');
assert.ok(!musOnly.includes('aecho'), 'music reverb off adds no aecho');
// Music delay: parsed, adelay lands after loudnorm with a re-trim
// to the clip and the fade-in moves to the entry (also under
// ducking), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicSrc: '/media/uploads/bed.mp3',
  musicDelay: 'one',
}).musicDelay, 'one');
const musicDelayOne = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicDelay: 'one', musicDucking: true,
});
assert.ok(musicDelayOne.includes('adelay=1000:all=1,atrim=0:4.000,asetpts=N/SR/TB,volume='),
  musicDelayOne);
assert.ok(musicDelayOne.includes('afade=t=in:st=1.000:d=1.000,afade=t=out:st=3.000:d=1.000'),
  musicDelayOne);
assert.ok(musicDelayOne.includes('sidechaincompress'), 'music delay works under ducking');
assert.ok(!musOnly.includes('adelay'), 'music delay none adds no adelay');
// Music ducking strength: parsed, normal is the original sidechain
// byte for byte, light/strong swap the compressor parameters.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', musicDucking: true, musicDuckingStrength: 'strong',
}).musicDuckingStrength, 'strong');
const duckStrengthFilter = (musicDuckingStrength?: 'light' | 'normal' | 'strong') => motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicDucking: true, musicDuckingStrength,
});
assert.ok(duckStrengthFilter().includes(
  'sidechaincompress=threshold=0.02:ratio=8:attack=20:release=350[ducked]'),
  'ducking default is the original sidechain');
assert.equal(duckStrengthFilter(), duckStrengthFilter('normal'), 'explicit normal equals default');
assert.ok(duckStrengthFilter('light').includes(
  'sidechaincompress=threshold=0.04:ratio=4:attack=30:release=250[ducked]'),
  duckStrengthFilter('light'));
assert.ok(duckStrengthFilter('strong').includes(
  'sidechaincompress=threshold=0.01:ratio=12:attack=10:release=500[ducked]'),
  duckStrengthFilter('strong'));
// Whole-mix audio fade: parsed, afade pair lands last on every audio
// shape (voice only / mix / music only), absent by default.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', audioSrc: '/media/uploads/voice.mp3',
  audioFade: true,
}).audioFade, true);
const fadeVoice = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, audioFade: true,
});
assert.ok(fadeVoice.includes('volume=1.000,afade=t=in:st=0:d=0.500,afade=t=out:st=3.500:d=0.500[aout]'), fadeVoice);
const fadeMix = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, musicDucking: true, audioFade: true,
});
assert.ok(fadeMix.includes('normalize=0,afade=t=in:st=0:d=0.500,afade=t=out:st=3.500:d=0.500[aout]'), fadeMix);
const fadeMusicOnly = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasMusic: true, audioFade: true,
});
assert.ok(fadeMusicOnly.includes('[music]afade=t=in:st=0:d=0.500,afade=t=out:st=3.500:d=0.500[aout]'), fadeMusicOnly);
assert.ok(!voiceOnly.includes('afade'), 'no audio fade by default');

// Brand logo: parsed + filter input index after scenes/voice/music,
// scaled to a frame-width fraction, alpha scaled, corner overlay last.
const logoReq = parseMotionVideoRequest({
  src: '/media/uploads/a.png', logoSrc: '/media/uploads/logo.png',
  logoPosition: 'bottom-left', logoSize: 'large', logoOpacity: 0.5,
});
assert.equal(logoReq.logoSrc, '/media/uploads/logo.png');
assert.equal(logoReq.logoPosition, 'bottom-left');
assert.equal(logoReq.logoSize, 'large');
assert.equal(logoReq.logoOpacity, 0.5);
const logoFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: true, hasMusic: true, hasLogo: true,
  logoPosition: 'bottom-left', logoSize: 'large', logoOpacity: 0.5,
  captionsFile: 'captions.ass',
});
assert.ok(logoFilter.includes('[3:v]scale=180:-2,format=rgba,colorchannelmixer=aa=0.500[logo]'), logoFilter);
assert.ok(logoFilter.includes('[vcap][logo]overlay=29:H-h-29[vlogo]'), logoFilter);

// Quality: high is 1080p-class in every ratio, standard is the original.
assert.deepEqual(motionDimensions('9:16'), { width: 720, height: 1280 });
assert.deepEqual(motionDimensions('9:16', 'high'), { width: 1080, height: 1920 });
assert.deepEqual(motionDimensions('16:9', 'high'), { width: 1920, height: 1080 });
assert.deepEqual(motionDimensions('1:1', 'high'), { width: 1620, height: 1620 });
// 4:5 feed portrait: 720x900 standard, 1080x1350 high (Facebook/Instagram).
assert.deepEqual(motionDimensions('4:5'), { width: 720, height: 900 });
assert.deepEqual(motionDimensions('4:5', 'high'), { width: 1080, height: 1350 });
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', ratio: '4:5',
}).ratio, '4:5');
const feedAss = buildMotionAss({
  captions: ['منشور'], ratio: '4:5', quality: 'high', sceneSeconds: [4],
});
assert.ok(feedAss?.includes('PlayResX: 1080') && feedAss.includes('PlayResY: 1350'));
assert.equal(parseMotionVideoRequest(
  { src: '/media/uploads/a.png', quality: 'high' }).quality, 'high');
const highFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  quality: 'high', hasAudio: false, hasLogo: true, logoSize: 'medium',
});
assert.ok(highFilter.includes('s=1080x1920'), highFilter);
assert.ok(highFilter.includes('[1:v]scale=194:-2'), highFilter); // logo 18% of 1080
const highAss = buildMotionAss({
  captions: ['ترجمة'], ratio: '9:16', quality: 'high', sceneSeconds: [4],
});
assert.ok(highAss?.includes('PlayResX: 1080') && highAss.includes('PlayResY: 1920'));

// Clip fade: parsed, filter fades the finished frame in/out, capped on
// a short clip so the two fades never overlap.
assert.equal(parseMotionVideoRequest(
  { src: '/media/uploads/a.png', clipFade: 'white' }).clipFade, 'white');
const fadeFilter = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false, hasLogo: true, clipFade: 'black',
});
assert.ok(fadeFilter.includes(
  '[vlogo]fade=t=in:st=0:d=0.500:color=black,fade=t=out:st=3.500:d=0.500:color=black[vfade]'),
  fadeFilter);
const shortFade = motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 1 }], ratio: '9:16',
  hasAudio: false, clipFade: 'white',
});
assert.ok(shortFade.includes('fade=t=out:st=0.500:d=0.500:color=white'), shortFade);
assert.ok(!motionSequenceFilter({
  scenes: [{ motion: 'zoom-in', durationSeconds: 4 }], ratio: '9:16',
  hasAudio: false,
}).includes('[vfade]'), 'no fade by default');

// New camera moves: vertical pans + static parse, bogus rejected, and
// their zoompan expressions move only on the vertical axis (or not at all).
for (const motion of ['pan-up', 'pan-down', 'static'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', motion,
  }).motion, motion);
}
assert.throws(() => parseMotionVideoRequest({
  src: '/media/uploads/a.png', motion: 'spin',
}));
assert.ok(motionFilter('pan-up', '9:16', 4).includes("y='(ih-ih/zoom)*(0.5+"));
assert.ok(motionFilter('pan-down', '9:16', 4).includes("y='(ih-ih/zoom)*(0.5-"));
assert.ok(motionFilter('static', '9:16', 4).includes("z='1'"));

// Image fit: parsed (default crop = original cover), blur composes the
// whole image over a blurred cover copy, bars pads with black; blur
// split labels stay unique across scenes.
for (const imageFit of ['crop', 'blur', 'bars'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', imageFit,
  }).imageFit, imageFit);
}
const blurFilter = motionSequenceFilter({
  scenes: [
    { motion: 'zoom-in', durationSeconds: 2 },
    { motion: 'pan-left', durationSeconds: 2 },
  ],
  ratio: '9:16', hasAudio: false, imageFit: 'blur',
});
assert.ok(blurFilter.includes('split=2[fitbg0][fitfg0]'), blurFilter);
assert.ok(blurFilter.includes('split=2[fitbg1][fitfg1]'), blurFilter);
assert.ok(blurFilter.includes('gblur=sigma=40'), blurFilter);
assert.ok(blurFilter.includes('force_original_aspect_ratio=decrease[fitimg0]'), blurFilter);
assert.ok(blurFilter.includes('[fitblur0][fitimg0]overlay=(W-w)/2:(H-h)/2'), blurFilter);
const barsFilter = motionFilter('static', '9:16', 2, 'standard', 'bars');
assert.ok(barsFilter.includes('force_original_aspect_ratio=decrease'), barsFilter);
assert.ok(barsFilter.includes('pad=1440:2560:(ow-iw)/2:(oh-ih)/2:color=black'), barsFilter);
assert.ok(!motionFilter('static', '9:16', 2).includes('pad='), 'crop stays the original');

// Crop focus: parsed (default center), center keeps the bare crop
// filter, top/bottom/left/right shift the crop window to that edge.
for (const cropFocus of ['center', 'top', 'bottom', 'left', 'right'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', cropFocus,
  }).cropFocus, cropFocus);
}
assert.ok(motionFilter('static', '9:16', 2).includes('crop=1440:2560,zoompan'),
  'center focus is the original bare crop');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'top')
  .includes('crop=1440:2560:(iw-ow)/2:0,zoompan'));
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'bottom')
  .includes('crop=1440:2560:(iw-ow)/2:ih-oh,zoompan'));
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'left')
  .includes('crop=1440:2560:0:(ih-oh)/2,zoompan'));
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'right')
  .includes('crop=1440:2560:iw-ow:(ih-oh)/2,zoompan'));
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, cropFocus: 'top',
}).includes('crop=1440:2560:(iw-ow)/2:0'), 'sequence passes crop focus');

// Color grade: parsed (default none), none keeps the original filter
// byte for byte, each preset appends its grade before format=yuv420p
// (captions/logo are applied later, so they stay ungraded), and the
// sequence passes it through for every fit.
for (const colorGrade of ['none', 'vivid', 'warm', 'cool', 'mono'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', colorGrade,
  }).colorGrade, colorGrade);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none'),
  'explicit none equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'vivid')
  .includes('eq=saturation=1.35:contrast=1.06,format=yuv420p'), 'vivid grade');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'warm')
  .includes('colorchannelmixer=rr=1.12:gg=1.02:bb=0.82,format=yuv420p'), 'warm grade');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'cool')
  .includes('colorchannelmixer=rr=0.88:gg=1.02:bb=1.18,format=yuv420p'), 'cool grade');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'mono')
  .includes('hue=s=0,format=yuv420p'), 'mono grade on bars fit');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, colorGrade: 'mono',
}).includes('hue=s=0'), 'sequence passes color grade');

// Vignette: parsed (default none), none keeps the original filter byte
// for byte, light/strong append after the grade before format=yuv420p
// (captions/logo later, so they stay bright), sequence passes it.
for (const vignette of ['none', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', vignette,
  }).vignette, vignette);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none'),
  'explicit no vignette equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'light')
  .includes('vignette=angle=0.4,format=yuv420p'), 'light vignette');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'mono', 'strong')
  .includes('hue=s=0,vignette=angle=0.75,format=yuv420p'), 'strong vignette after grade on bars');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, vignette: 'strong',
}).includes('vignette=angle=0.75'), 'sequence passes vignette');

// Film grain: parsed (default none), none keeps the original filter
// byte for byte, light/strong append temporal noise after grade and
// vignette before format=yuv420p, sequence passes it.
for (const grain of ['none', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', grain,
  }).grain, grain);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none'),
  'explicit no grain equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'light')
  .includes('noise=alls=8:allf=t,format=yuv420p'), 'light grain');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'mono', 'strong', 'strong')
  .includes('hue=s=0,vignette=angle=0.75,noise=alls=18:allf=t,format=yuv420p'),
  'strong grain after grade+vignette on bars');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, grain: 'strong',
}).includes('noise=alls=18:allf=t'), 'sequence passes grain');

// Image tone: parsed (default none), none keeps the original filter
// byte for byte, brighter/darker/contrast put eq before the grade,
// sequence passes it.
for (const imageTone of ['none', 'brighter', 'darker', 'contrast'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', imageTone,
  }).imageTone, imageTone);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'none'),
  'explicit no image tone equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'brighter')
  .includes('eq=brightness=0.08:contrast=1.03,format=yuv420p'), 'brighter tone');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'mono', 'none', 'none', false, 0, 'contrast')
  .includes('eq=contrast=1.18:saturation=1.12,hue=s=0,format=yuv420p'), 'contrast tone before grade on bars');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, imageTone: 'darker',
}).includes('eq=brightness=-0.08:contrast=1.03'), 'sequence passes image tone');

// Image sharpness: parsed (default none), none keeps the original
// filter byte for byte, light/strong put luma-only unsharp after the
// tone fix and before the grade, sequence passes it.
for (const imageSharpness of ['none', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', imageSharpness,
  }).imageSharpness, imageSharpness);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'none', 'none'),
  'explicit no image sharpness equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'none', 'light')
  .includes('unsharp=5:5:0.8:5:5:0.0,format=yuv420p'), 'light sharpness');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'mono', 'none', 'none', false, 0, 'contrast', 'strong')
  .includes('eq=contrast=1.18:saturation=1.12,unsharp=5:5:1.6:5:5:0.0,hue=s=0,format=yuv420p'),
  'strong sharpness after tone before grade on bars');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, imageSharpness: 'strong',
}).includes('unsharp=5:5:1.6:5:5:0.0'), 'sequence passes image sharpness');

// Image denoise: parsed (default none), none keeps the original
// filter byte for byte, light/strong put nlmeans on the source
// still after rotate/flip and before fitting (so it cleans the
// still, not every output frame), sequence passes it.
for (const imageDenoise of ['none', 'light', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', imageDenoise,
  }).imageDenoise, imageDenoise);
}
assert.equal(
  motionFilter('static', '9:16', 2),
  motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'none', 'none', 'none'),
  'explicit no image denoise equals the default filter');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'crop', 0, 'normal', 30, 'center', 'none', 'none', 'none', false, 0, 'none', 'none', 'light')
  .startsWith('nlmeans=s=7:p=5:r=9,scale='), 'light denoise before fitting');
assert.ok(motionFilter('static', '9:16', 2, 'standard', 'bars', 0, 'normal', 30, 'center', 'none', 'none', 'none', true, 90, 'none', 'none', 'strong')
  .startsWith('transpose=1,hflip,nlmeans=s=10:p=5:r=9,scale='),
  'strong denoise after rotate/flip on bars');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, imageDenoise: 'strong',
}).includes('nlmeans=s=10:p=5:r=9'), 'sequence passes image denoise');

// Progress bar: parsed (default none), none adds no bar source, bottom
// slides an orange strip in over the clip total, top pins it to y=0,
// and it sits before the whole-clip fade so the fade covers it.
for (const progressBar of ['none', 'bottom', 'top'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', progressBar,
  }).progressBar, progressBar);
}
const noBar = motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false,
});
assert.ok(!noBar.includes('progbar'), 'no progress bar by default');
assert.equal(noBar, motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, progressBar: 'none',
}), 'explicit no progress bar equals the default filter');
const bottomBar = motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }, { motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, progressBar: 'bottom', clipFade: 'black',
});
assert.ok(bottomBar.includes(
  "color=c=0xf97316:s=720x10:r=30:d=3.500[progbar];[vout][progbar]overlay=x='-W+W*t/3.500':y=H-h[vprog]"),
  'bottom progress bar tracks the 3.5s total');
assert.ok(bottomBar.indexOf('[vprog]') < bottomBar.indexOf('fade=t=in'),
  'progress bar under the clip fade');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, progressBar: 'top',
}).includes("overlay=x='-W+W*t/2.000':y=0[vprog]"), 'top progress bar');
// Progress-bar colour: parsed (default orange = original bar), each
// colour maps to its hex in the bar source, and colour alone (bar
// none) adds nothing.
for (const progressBarColor of ['orange', 'navy', 'white', 'yellow'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', progressBarColor,
  }).progressBarColor, progressBarColor);
}
assert.equal(noBar, motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, progressBarColor: 'navy',
}), 'bar colour without a bar equals the default filter');
for (const [progressBarColor, hex] of [
  ['orange', '0xf97316'], ['navy', '0x0b1f3a'],
  ['white', '0xffffff'], ['yellow', '0xffe600'],
] as const) {
  assert.ok(motionSequenceFilter({
    scenes: [{ motion: 'static', durationSeconds: 2 }],
    ratio: '9:16', hasAudio: false, progressBar: 'bottom', progressBarColor,
  }).includes(`color=c=${hex}:s=720x10`), `${progressBarColor} progress bar`);
}

// Frame border: parsed (default none), none adds no drawbox and equals
// the default filter, colours map to the brand palette with thickness
// scaling by width, after the progress bar, before the clip fade.
for (const frameBorder of ['none', 'orange', 'navy', 'white'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', frameBorder,
  }).frameBorder, frameBorder);
}
assert.ok(!noBar.includes('drawbox'), 'no frame border by default');
assert.equal(noBar, motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, frameBorder: 'none',
}), 'explicit no frame border equals the default filter');
const bordered = motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, progressBar: 'bottom',
  frameBorder: 'orange', clipFade: 'black',
});
assert.ok(bordered.includes(
  '[vprog]drawbox=x=0:y=0:w=iw:h=ih:color=0xf97316:t=11[vborder]'),
  'orange border 11px at 720 wide, over the progress bar');
assert.ok(bordered.indexOf('[vborder]') < bordered.indexOf('fade=t=in'),
  'frame border under the clip fade');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', quality: 'high', hasAudio: false, frameBorder: 'navy',
}).includes('drawbox=x=0:y=0:w=iw:h=ih:color=0x0b1f3a:t=16[vborder]'),
  'navy border scales to 16px at 1080 wide');
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '1:1', hasAudio: false, frameBorder: 'white',
}).includes('color=0xffffff'), 'white border');

// Flip horizontal: parsed (default false), off adds no hflip and equals
// the default filter, on flips the still first in every fit mode so
// captions/logo burned later stay readable.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', flipHorizontal: true,
}).flipHorizontal, true);
assert.ok(!noBar.includes('hflip'), 'no flip by default');
assert.equal(noBar, motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, flipHorizontal: false,
}), 'explicit no flip equals the default filter');
for (const imageFit of ['crop', 'blur', 'bars'] as const) {
  const flipped = motionSequenceFilter({
    scenes: [{ motion: 'static', durationSeconds: 2 }],
    ratio: '9:16', hasAudio: false, imageFit, flipHorizontal: true,
  });
  assert.ok(flipped.includes('[0:v]hflip,'), `flip first for ${imageFit} fit`);
}

// Image rotation: parsed (default 0), 0 adds nothing and equals the
// default filter, each quarter-turn rotates the still first in every
// fit mode (before flip) so captions/logo stay upright.
for (const imageRotation of [0, 90, 180, 270] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', imageRotation,
  }).imageRotation, imageRotation);
}
assert.ok(!noBar.includes('transpose'), 'no rotation by default');
assert.equal(noBar, motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, imageRotation: 0,
}), 'explicit no rotation equals the default filter');
const rotationFilters = { 90: 'transpose=1', 180: 'hflip,vflip', 270: 'transpose=2' } as const;
for (const imageFit of ['crop', 'blur', 'bars'] as const) {
  for (const [deg, filter] of Object.entries(rotationFilters)) {
    const rotated = motionSequenceFilter({
      scenes: [{ motion: 'static', durationSeconds: 2 }],
      ratio: '9:16', hasAudio: false, imageFit,
      imageRotation: Number(deg) as 90 | 180 | 270,
    });
    assert.ok(rotated.includes(`[0:v]${filter},`),
      `rotation ${deg} first for ${imageFit} fit`);
  }
}
assert.ok(motionSequenceFilter({
  scenes: [{ motion: 'static', durationSeconds: 2 }],
  ratio: '9:16', hasAudio: false, imageRotation: 90, flipHorizontal: true,
}).includes('[0:v]transpose=1,hflip,'), 'rotation runs before flip');

// Motion intensity: parsed (missing/empty -> normal, bogus rejected),
// normal reproduces the original zoom/pan expressions byte for byte,
// subtle/strong scale the zoom endpoint, pan travel and pan zoom, and
// static never moves at any strength.
assert.equal(parseMotionIntensity(undefined), 'normal');
assert.equal(parseMotionIntensity(null), 'normal');
assert.equal(parseMotionIntensity(''), 'normal');
assert.throws(() => parseMotionIntensity('warp'));
assert.deepEqual(MOTION_INTENSITIES, {
  subtle: { zoom: 0.25, panTravel: 0.1, panZoom: 1.1 },
  normal: { zoom: 0.5, panTravel: 0.2, panZoom: 1.2 },
  strong: { zoom: 0.8, panTravel: 0.35, panZoom: 1.35 },
});
for (const motionIntensity of ['subtle', 'normal', 'strong'] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', motionIntensity,
  }).motionIntensity, motionIntensity);
}
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', motionIntensity: '',
}).motionIntensity, 'normal');
// 4s = 120 frames: zoom step = total/120, pan step = travel/120.
assert.ok(motionFilter('zoom-in', '9:16', 4)
  .includes("z='min(1+0.004167*on,1.5)'"), 'normal zoom-in is the original');
assert.equal(
  motionFilter('zoom-in', '9:16', 4),
  motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal'),
  'explicit normal equals the default filter');
assert.ok(motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'subtle')
  .includes("z='min(1+0.002083*on,1.25)'"), 'subtle zoom-in ends at 1.25');
assert.ok(motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'strong')
  .includes("z='min(1+0.006667*on,1.8)'"), 'strong zoom-in ends at 1.8');
assert.ok(motionFilter('zoom-out', '9:16', 4, 'standard', 'crop', 0, 'subtle')
  .includes("z='max(1.25-0.002083*on,1)'"), 'subtle zoom-out starts at 1.25');
assert.ok(motionFilter('zoom-out', '9:16', 4, 'standard', 'crop', 0, 'strong')
  .includes("z='max(1.8-0.006667*on,1)'"), 'strong zoom-out starts at 1.8');
assert.ok(motionFilter('pan-left', '9:16', 4)
  .includes("z='1.2':x='(iw-iw/zoom)*(0.5+0.001667*on)'"), 'normal pan is the original');
assert.ok(motionFilter('pan-left', '9:16', 4, 'standard', 'crop', 0, 'subtle')
  .includes("z='1.1':x='(iw-iw/zoom)*(0.5+0.000833*on)'"), 'subtle pan');
assert.ok(motionFilter('pan-down', '9:16', 4, 'standard', 'crop', 0, 'strong')
  .includes("z='1.35':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(0.5-0.002917*on)'"),
  'strong pan');
assert.equal(
  motionFilter('static', '9:16', 4, 'standard', 'crop', 0, 'strong'),
  motionFilter('static', '9:16', 4),
  'static is unaffected by intensity');
const strongSeqFilter = motionSequenceFilter({
  scenes: [
    { motion: 'zoom-in', durationSeconds: 4 },
    { motion: 'pan-left', durationSeconds: 4 },
  ],
  ratio: '9:16', hasAudio: false, motionIntensity: 'strong',
});
assert.ok(strongSeqFilter.includes("z='min(1+0.006667*on,1.8)'"), strongSeqFilter);
assert.ok(strongSeqFilter.includes("z='1.35'"), strongSeqFilter);
assert.equal(
  motionSequenceFilter({
    scenes: [{ motion: 'zoom-in', durationSeconds: 4 }],
    ratio: '9:16', hasAudio: false,
  }),
  motionSequenceFilter({
    scenes: [{ motion: 'zoom-in', durationSeconds: 4 }],
    ratio: '9:16', hasAudio: false, motionIntensity: 'normal',
  }),
  'sequence default equals explicit normal');

// Frame rate: parsed (missing/empty -> 30, 24/60 kept, bogus rejected),
// filter frame count + zoompan fps follow it, 30 is byte-identical to
// the original, and the sequence timebase follows too.
assert.deepEqual([...MOTION_FRAME_RATES], [24, 30, 60]);
assert.equal(parseMotionFrameRate(undefined), 30);
assert.equal(parseMotionFrameRate(null), 30);
assert.equal(parseMotionFrameRate(''), 30);
assert.equal(parseMotionFrameRate(24), 24);
assert.equal(parseMotionFrameRate('60'), 60);
assert.throws(() => parseMotionFrameRate(25));
assert.throws(() => parseMotionFrameRate('fast'));
for (const frameRate of [24, 30, 60] as const) {
  assert.equal(parseMotionVideoRequest({
    src: '/media/uploads/a.png', frameRate,
  }).frameRate, frameRate);
}
assert.equal(
  motionFilter('zoom-in', '9:16', 4),
  motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal', 30),
  'explicit 30fps equals the original filter');
assert.ok(motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal', 24)
  .includes('d=96') && motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal', 24)
  .includes('fps=24'), '24fps: 96 frames over 4s');
assert.ok(motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal', 60)
  .includes('d=240') && motionFilter('zoom-in', '9:16', 4, 'standard', 'crop', 0, 'normal', 60)
  .includes('fps=60'), '60fps: 240 frames over 4s');
const fps60Seq = motionSequenceFilter({
  scenes: [
    { motion: 'zoom-in', durationSeconds: 2 },
    { motion: 'pan-left', durationSeconds: 2 },
  ],
  ratio: '9:16', hasAudio: false, frameRate: 60,
});
assert.ok(fps60Seq.includes('trim=end_frame=120,setpts=N/(60*TB)'), fps60Seq);
assert.equal(
  motionSequenceFilter({
    scenes: [{ motion: 'zoom-in', durationSeconds: 4 }],
    ratio: '9:16', hasAudio: false,
  }),
  motionSequenceFilter({
    scenes: [{ motion: 'zoom-in', durationSeconds: 4 }],
    ratio: '9:16', hasAudio: false, frameRate: 30,
  }),
  'sequence default equals explicit 30fps');

// Filter: cover-crop headroom + zoompan at target size/fps.
const f = motionFilter('pan-left', '16:9', 4);
assert.ok(f.includes('scale=2560:1440') && f.includes('crop=2560:1440'));
assert.ok(f.includes(`d=${4 * MOTION_FPS}`) && f.includes('s=1280x720') && f.includes(`fps=${MOTION_FPS}`));

// Sequence filter: per-scene segments, xfade offsets, fitted audio.
const sf = motionSequenceFilter({
  scenes: [
    { motion: 'zoom-in', durationSeconds: 4 },
    { motion: 'pan-left', durationSeconds: 4 },
    { motion: 'zoom-out', durationSeconds: 4 },
  ],
  ratio: '9:16', hasAudio: true,
});
assert.ok(sf.includes('[0:v]') && sf.includes('[1:v]') && sf.includes('[2:v]'));
assert.ok(sf.includes('xfade=transition=fade:duration=0.5:offset=3.500'));
assert.ok(sf.includes('xfade=transition=fade:duration=0.5:offset=7.000'));
assert.ok(sf.includes('[3:a]') && sf.includes('atrim=0:11.000') && sf.includes('[aout]'));

// Transition look: parsed, and every kind keeps the same xfade
// duration/offset so caption/audio timing never moves.
assert.equal(parseMotionVideoRequest({
  src: '/media/uploads/a.png', transition: 'fadeblack',
}).transition, 'fadeblack');
// Transition speed: parsed, overlap/total/filter/ASS timing follow it.
const slowReq = parseMotionVideoRequest({
  scenes: [{ src: '/media/uploads/a.png' }, { src: '/media/uploads/b.png' }],
  durationSeconds: 2, transitionSpeed: 'slow',
});
assert.equal(slowReq.transitionSpeed, 'slow');
assert.equal(slowReq.totalSeconds, 3.2); // 2+2-0.8
assert.equal(motionTotalSeconds([2, 2], 0.2), 3.8);
const slowFilter = motionSequenceFilter({
  scenes: [
    { motion: 'zoom-in', durationSeconds: 2 },
    { motion: 'pan-left', durationSeconds: 2 },
  ],
  ratio: '9:16', hasAudio: true, transitionSpeed: 'slow',
});
assert.ok(slowFilter.includes('xfade=transition=fade:duration=0.8:offset=1.200'), slowFilter);
assert.ok(slowFilter.includes('atrim=0:3.200'), slowFilter);
const slowAss = buildMotionAss({
  captions: ['أول', 'تاني'], ratio: '9:16', sceneSeconds: [2, 2], transitionSeconds: 0.8,
});
assert.ok(slowAss && slowAss.includes('Dialogue: 0,0:00:00.00,0:00:01.60,Caption'), slowAss);
assert.ok(slowAss.includes('Dialogue: 0,0:00:01.60,0:00:03.20,Caption'), slowAss);
for (const transition of ['fadeblack', 'fadewhite', 'slideleft'] as const) {
  const tf = motionSequenceFilter({
    scenes: [
      { motion: 'zoom-in', durationSeconds: 4 },
      { motion: 'pan-left', durationSeconds: 4 },
    ],
    ratio: '9:16', hasAudio: false, transition,
  });
  assert.ok(tf.includes(`xfade=transition=${transition}:duration=0.5:offset=3.500`), tf);
}

// Real render: generated still -> 2s vertical zoom-in clip.
const dir = mkdtempSync(join(tmpdir(), 'occ-motion-'));
try {
  const img = join(dir, 'still.png');
  const out = join(dir, 'out.mp4');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=800x800:duration=1:rate=1',
    '-frames:v', '1', img], { stdio: 'ignore' });
  await renderMotionVideo({ inputPath: img, outputPath: out, durationSeconds: 2, motion: 'zoom-in', ratio: '9:16' });
  assert.ok(statSync(out).size > 0);
  const probe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,width,height,r_frame_rate',
    '-show_entries', 'format=duration', '-of', 'json', out,
  ], { encoding: 'utf8' })) as {
    streams: { codec_name: string; width: number; height: number }[];
    format: { duration: string };
  };
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(probe.streams[0].width, 720);
  assert.equal(probe.streams[0].height, 1280);
  const dur = Number(probe.format.duration);
  assert.ok(dur > 1.8 && dur < 2.2, `duration ${dur}`);

  // Real sequence render: 3 stills x 2s with crossfades + a 1s tone that
  // must be padded to the 5s clip (6s of scenes - 2x0.5s fades).
  const stills = ['red', 'green', 'blue'].map((color, i) => {
    const p = join(dir, `scene${i}.png`);
    execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', `color=c=${color}:size=800x800`,
      '-frames:v', '1', p], { stdio: 'ignore' });
    return p;
  });
  const tone = join(dir, 'voice.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', tone],
    { stdio: 'ignore' });
  const seqOut = join(dir, 'seq.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in' },
      { inputPath: stills[1], motion: 'pan-left' },
      { inputPath: stills[2], motion: 'zoom-out' },
    ],
    audioPath: tone, outputPath: seqOut, durationSeconds: 2, ratio: '9:16',
  });
  const seqProbe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height',
    '-show_entries', 'format=duration', '-of', 'json', seqOut,
  ], { encoding: 'utf8' })) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
    format: { duration: string };
  };
  const v = seqProbe.streams.find((s) => s.codec_type === 'video');
  const a = seqProbe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(v && v.codec_name === 'h264' && v.width === 720 && v.height === 1280, JSON.stringify(v));
  assert.ok(a && a.codec_name === 'aac', JSON.stringify(a));
  const seqDur = Number(seqProbe.format.duration);
  assert.ok(seqDur > 4.8 && seqDur < 5.2, `sequence duration ${seqDur}`);

  // Real captioned render: Arabic caption per scene burned in. Proof is
  // pixel-level: near-white pixels in the bottom caption band of a frame
  // from scene 1 (solid red still, so white can only be caption text).
  const capOut = join(dir, 'cap.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in', caption: 'ده أول مشهد في الفيديو' },
      { inputPath: stills[2], motion: 'zoom-out', caption: 'والمشهد التاني هنا' },
    ],
    outputPath: capOut, durationSeconds: 2, ratio: '9:16',
  });
  const band = execFileSync(ffmpegBin(), [
    '-v', 'error', '-ss', '1', '-i', capOut, '-frames:v', '1',
    '-vf', 'crop=720:320:0:960,format=gray', '-f', 'rawvideo', '-',
  ], { maxBuffer: 4 * 1024 * 1024 });
  let bright = 0;
  for (const px of band) if (px > 200) bright++;
  assert.ok(bright > 500, `caption band bright pixels ${bright}`);

  // Real varied-duration render: 2s + 4s scenes = 5.5s clip.
  const variedOut = join(dir, 'varied.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in', durationSeconds: 2, caption: 'مشهد قصير' },
      { inputPath: stills[1], motion: 'pan-right', durationSeconds: 4, caption: 'مشهد أطول منه' },
    ],
    outputPath: variedOut, durationSeconds: 5, ratio: '9:16',
  });
  const variedDur = Number((JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', variedOut,
  ], { encoding: 'utf8' })) as { format: { duration: string } }).format.duration);
  assert.ok(variedDur > 5.3 && variedDur < 5.7, `varied duration ${variedDur}`);
  // Real music render: 1s music bed looped under a 1s voice on a 3.5s
  // clip — audio must span the clip and stay audible past the voice end.
  const bed = join(dir, 'bed.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=1', bed],
    { stdio: 'ignore' });
  const musOut = join(dir, 'music.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in' },
      { inputPath: stills[1], motion: 'pan-left' },
    ],
    audioPath: tone, musicPath: bed, musicVolume: 0.5,
    outputPath: musOut, durationSeconds: 2, ratio: '9:16',
  });
  const musDur = Number((JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', musOut,
  ], { encoding: 'utf8' })) as { format: { duration: string } }).format.duration);
  assert.ok(musDur > 3.3 && musDur < 3.7, `music clip duration ${musDur}`);
  const tail = execFileSync(ffmpegBin(), [
    '-v', 'error', '-ss', '2.5', '-i', musOut, '-t', '0.8',
    '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-',
  ], { maxBuffer: 1024 * 1024 });
  let peak = 0;
  for (let i = 0; i + 1 < tail.length; i += 2) {
    peak = Math.max(peak, Math.abs(tail.readInt16LE(i)));
  }
  assert.ok(peak > 1000, `looped music tail peak ${peak} (voice ended at 1s)`);
  // Real voice-gain render: same tone at 25% must peak far below the
  // as-recorded render (seqOut) — proves volume= reaches the voice chain.
  const peakOf = (file: string) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-t', '0.8',
      '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-',
    ], { maxBuffer: 1024 * 1024 });
    let pk = 0;
    for (let i = 0; i + 1 < pcm.length; i += 2) pk = Math.max(pk, Math.abs(pcm.readInt16LE(i)));
    return pk;
  };
  const quietOut = join(dir, 'voice-quiet.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: tone, voiceVolume: 0.25,
    outputPath: quietOut, durationSeconds: 2, ratio: '9:16',
  });
  const fullPeak = peakOf(seqOut);
  const quietPeak = peakOf(quietOut);
  assert.ok(fullPeak > 1000, `as-recorded voice peak ${fullPeak}`);
  assert.ok(quietPeak < fullPeak * 0.45,
    `25% voice peak ${quietPeak} vs as-recorded ${fullPeak}`);
  // Real ducking render: 3s voice (440Hz) over a looped 1200Hz bed on
  // a 6s clip. Goertzel at the bed frequency: while the voice sounds
  // the ducked bed must sit far below the constant bed; after the
  // voice ends it must recover to about the same level.
  const voiceLong = join(dir, 'voice-long.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', voiceLong],
    { stdio: 'ignore' });
  const bedHigh = join(dir, 'bed-high.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=1200:duration=1', bedHigh],
    { stdio: 'ignore' });
  const bedAmp = (file: string, t0: number, t1: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    const sr = 44100;
    const from = Math.floor(t0 * sr); const to = Math.floor(t1 * sr);
    let re = 0; let im = 0;
    for (let i = from; i < to; i++) {
      const x = pcm.readInt16LE(i * 2);
      const phase = 2 * Math.PI * 1200 * i / sr;
      re += x * Math.cos(phase); im += x * Math.sin(phase);
    }
    return 2 * Math.hypot(re, im) / (to - from);
  };
  const duckOut = join(dir, 'ducked.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: voiceLong, musicPath: bedHigh, musicVolume: 0.5, musicDucking: true,
    outputPath: duckOut, durationSeconds: 6, ratio: '9:16',
  });
  const constOut = join(dir, 'constant-bed.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: voiceLong, musicPath: bedHigh, musicVolume: 0.5,
    outputPath: constOut, durationSeconds: 6, ratio: '9:16',
  });
  const duckDuring = bedAmp(duckOut, 1.5, 2.8);
  const constDuring = bedAmp(constOut, 1.5, 2.8);
  const duckAfter = bedAmp(duckOut, 3.8, 4.8);
  const constAfter = bedAmp(constOut, 3.8, 4.8);
  assert.ok(constDuring > 500, `constant bed amp ${constDuring}`);
  assert.ok(duckDuring < constDuring * 0.5,
    `ducked bed during voice ${duckDuring} vs constant ${constDuring}`);
  assert.ok(duckAfter > constAfter * 0.7,
    `ducked bed after voice ${duckAfter} vs constant ${constAfter}`);
  // Real loudness-evening render: voice is 3s quiet (0.4x) then 3s loud
  // (7x) of the same tone on a 6s clip. Raw peaks differ >10x; with
  // voiceNormalize they must land within 2x of each other.
  const uneven = join(dir, 'voice-uneven.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
    '-filter_complex', '[0:a]volume=0.4[q];[1:a]volume=7[l];[q][l]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', uneven], { stdio: 'ignore' });
  const segPeak = (file: string, t0: number, t1: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    let pk = 0;
    for (let i = Math.floor(t0 * 44100); i < Math.floor(t1 * 44100); i++) {
      pk = Math.max(pk, Math.abs(pcm.readInt16LE(i * 2)));
    }
    return pk;
  };
  const normOut = join(dir, 'voice-normalized.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: uneven, voiceNormalize: true,
    outputPath: normOut, durationSeconds: 6, ratio: '9:16',
  });
  const rawOut = join(dir, 'voice-raw.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: uneven,
    outputPath: rawOut, durationSeconds: 6, ratio: '9:16',
  });
  const rawQuiet = segPeak(rawOut, 1, 2.5); const rawLoud = segPeak(rawOut, 4, 5.5);
  const normQuiet = segPeak(normOut, 1, 2.5); const normLoud = segPeak(normOut, 4, 5.5);
  assert.ok(rawLoud > rawQuiet * 8, `raw uneven ${rawQuiet}/${rawLoud}`);
  assert.ok(normQuiet > rawQuiet * 2, `quiet lifted ${rawQuiet} -> ${normQuiet}`);
  assert.ok(normLoud < normQuiet * 2 && normQuiet < normLoud * 2,
    `evened peaks ${normQuiet}/${normLoud}`);
  // Real audio-fade render: constant tone on a 4s clip — with audioFade
  // the first/last 0.1s peaks must sit well under the middle; raw they
  // match the middle (hard start/end).
  const fadeTone = join(dir, 'tone.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=440:duration=4', fadeTone], { stdio: 'ignore' });
  const audioFadeOut = join(dir, 'audio-fade.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: fadeTone, audioFade: true,
    outputPath: audioFadeOut, durationSeconds: 4, ratio: '9:16',
  });
  const hardOut = join(dir, 'audio-hard.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: fadeTone,
    outputPath: hardOut, durationSeconds: 4, ratio: '9:16',
  });
  const fadeMid = segPeak(audioFadeOut, 1.5, 2.5);
  assert.ok(segPeak(audioFadeOut, 0, 0.1) < fadeMid * 0.35,
    `fade-in head ${segPeak(audioFadeOut, 0, 0.1)} vs mid ${fadeMid}`);
  assert.ok(segPeak(audioFadeOut, 3.9, 4) < fadeMid * 0.35,
    `fade-out tail ${segPeak(audioFadeOut, 3.9, 4)} vs mid ${fadeMid}`);
  assert.ok(segPeak(hardOut, 0, 0.1) > segPeak(hardOut, 1.5, 2.5) * 0.8,
    'hard start keeps full level at the head');
  // Real voice-speed render: 2s tone then silence on a 4s clip. At
  // faster (1.3x) the tone ends ~1.54s so 1.8-2.0s is silent; at slow
  // (0.9x) it runs to ~2.22s so 2.05-2.2s still sounds; raw 2.05-2.2s
  // is already silent.
  const burst = join(dir, 'voice-burst.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=2',
    '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', burst], { stdio: 'ignore' });
  const speedOut = async (voiceSpeed: 'slow' | 'faster' | undefined, name: string) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: burst, voiceSpeed,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const fasterOut = await speedOut('faster', 'voice-faster.mp4');
  const voiceSlowOut = await speedOut('slow', 'voice-slow.mp4');
  const burstRawOut = await speedOut(undefined, 'voice-burst-raw.mp4');
  assert.ok(segPeak(fasterOut, 0.5, 1.4) > 1000, 'faster tone present early');
  assert.ok(segPeak(fasterOut, 1.8, 2.0) < 100,
    `faster tone ended early, peak ${segPeak(fasterOut, 1.8, 2.0)}`);
  assert.ok(segPeak(voiceSlowOut, 2.05, 2.2) > 1000,
    `slow tone still sounding, peak ${segPeak(voiceSlowOut, 2.05, 2.2)}`);
  assert.ok(segPeak(burstRawOut, 2.05, 2.2) < 100, 'raw tone already ended');
  // Real voice-delay render: same 2s tone + silence on a 4s clip.
  // Delayed 1s the head is silent and the tone runs 1-3s, so 2.5-2.9s
  // sounds where the raw clip is already silent.
  const delayOut = join(dir, 'voice-delay-one.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: burst, voiceDelay: 'one',
    outputPath: delayOut, durationSeconds: 4, ratio: '9:16',
  });
  assert.ok(segPeak(delayOut, 0, 0.9) < 100,
    `delayed head silent, peak ${segPeak(delayOut, 0, 0.9)}`);
  assert.ok(segPeak(delayOut, 1.2, 1.9) > 1000, 'delayed tone present after 1s');
  assert.ok(segPeak(delayOut, 2.5, 2.9) > 1000,
    `delayed tone still sounding, peak ${segPeak(delayOut, 2.5, 2.9)}`);
  assert.ok(segPeak(burstRawOut, 2.5, 2.9) < 100, 'raw silent where delayed sounds');
  // Real voice-clarity render: loud 50Hz rumble under a 1kHz voice
  // tone. Light/strong must cut the rumble band hard while the voice
  // band survives (band RMS via bandpass+astats on the decoded PCM).
  const rumble = join(dir, 'voice-rumble.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=50:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-filter_complex', '[0:a]volume=0.8[r];[1:a]volume=0.3[v];[r][v]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', rumble], { stdio: 'ignore' });
  const bandRms = (file: string, freq: number, width: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn', '-af', `bandpass=f=${freq}:w=${width}`,
      '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    let sum = 0; const n = Math.floor(pcm.length / 2);
    for (let i = 4410; i < n; i++) { const v = pcm.readInt16LE(i * 2); sum += v * v; }
    return Math.sqrt(sum / Math.max(1, n - 4410));
  };
  const clarityOut = async (voiceClarity: 'light' | 'strong' | undefined, name: string) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: rumble, voiceClarity,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const clarityRawOut = await clarityOut(undefined, 'voice-clarity-raw.mp4');
  const clarityLightOut = await clarityOut('light', 'voice-clarity-light.mp4');
  const clarityStrongOut = await clarityOut('strong', 'voice-clarity-strong.mp4');
  const rumbleRaw = bandRms(clarityRawOut, 50, 20);
  const rumbleLight = bandRms(clarityLightOut, 50, 20);
  const rumbleStrong = bandRms(clarityStrongOut, 50, 20);
  assert.ok(rumbleLight < rumbleRaw * 0.5,
    `light clarity cuts rumble ${rumbleRaw} -> ${rumbleLight}`);
  assert.ok(rumbleStrong < rumbleLight * 0.7,
    `strong clarity cuts rumble further ${rumbleLight} -> ${rumbleStrong}`);
  assert.ok(bandRms(clarityStrongOut, 1000, 200) > bandRms(clarityRawOut, 1000, 200) * 0.6,
    'voice band survives strong clarity');
  // Real voice-trim render: 1.5s silence, 2s tone, 2s silence on a
  // 4s clip. Raw keeps the silent head and the tone runs to the end;
  // trimmed, the tone starts almost immediately (0.15s breath kept)
  // and the tail is silent. An all-silence take still renders.
  const padded = join(dir, 'voice-padded.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=2',
    '-af', 'volume=0.5,adelay=1500:all=1,apad=pad_dur=2', '-t', '5.5',
    padded], { stdio: 'ignore' });
  const trimOut = async (voiceTrimSilence: boolean | undefined, name: string) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: padded, voiceTrimSilence,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const trimRawOut = await trimOut(undefined, 'voice-trim-raw.mp4');
  const trimOnOut = await trimOut(true, 'voice-trim-on.mp4');
  assert.ok(segPeak(trimRawOut, 0, 0.9) < 100, 'raw head is the recorded silence');
  assert.ok(segPeak(trimRawOut, 3.4, 3.9) > 1000, 'raw tone runs to the clip end');
  assert.ok(segPeak(trimOnOut, 0.3, 0.9) > 1000,
    `trimmed tone starts right away, peak ${segPeak(trimOnOut, 0.3, 0.9)}`);
  assert.ok(segPeak(trimOnOut, 3.4, 3.9) < 100,
    `trimmed tail silent, peak ${segPeak(trimOnOut, 3.4, 3.9)}`);
  const silent = join(dir, 'voice-silent.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '3',
    silent], { stdio: 'ignore' });
  const trimSilentOut = join(dir, 'voice-trim-silent.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
    audioPath: silent, voiceTrimSilence: true,
    outputPath: trimSilentOut, durationSeconds: 4, ratio: '9:16',
  });
  assert.ok(statSync(trimSilentOut).size > 0, 'all-silence trimmed take still renders');
  assert.ok(segPeak(trimSilentOut, 0, 3.9) < 100, 'all-silence trimmed take stays silent');
  // Real voice-compression render: the uneven take (quiet 3s then
  // loud 3s, raw peaks >8x apart). Light must at least halve the
  // loud/quiet ratio and lift the quiet part; strong must pull the
  // ratio under 3x without clipping the loud part.
  const compressionOut = async (
    voiceCompression: 'light' | 'strong' | undefined, name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: uneven, voiceCompression,
      outputPath: out, durationSeconds: 6, ratio: '9:16',
    });
    return out;
  };
  const compLightOut = await compressionOut('light', 'voice-compression-light.mp4');
  const compStrongOut = await compressionOut('strong', 'voice-compression-strong.mp4');
  const compLightQuiet = segPeak(compLightOut, 1, 2.5);
  const compLightLoud = segPeak(compLightOut, 4, 5.5);
  const compStrongQuiet = segPeak(compStrongOut, 1, 2.5);
  const compStrongLoud = segPeak(compStrongOut, 4, 5.5);
  assert.ok(compLightQuiet > rawQuiet * 1.6,
    `light compression lifts quiet ${rawQuiet} -> ${compLightQuiet}`);
  assert.ok(compLightLoud < compLightQuiet * (rawLoud / rawQuiet) / 2,
    `light compression halves ratio ${compLightQuiet}/${compLightLoud}`);
  assert.ok(compStrongQuiet > rawQuiet * 2.5,
    `strong compression lifts quiet ${rawQuiet} -> ${compStrongQuiet}`);
  assert.ok(compStrongLoud < compStrongQuiet * 3,
    `strong compression evens peaks ${compStrongQuiet}/${compStrongLoud}`);
  assert.ok(compStrongLoud < 32000,
    `strong compression does not clip, peak ${compStrongLoud}`);
  // Real voice-denoise render: 3s of white noise (fan/room hiss)
  // then 3s of tone (speech stand-in) on a 6s clip. Light must cut
  // the noise RMS by at least 30%, strong by at least 65%, and the
  // tone must survive strong denoise at near-full level.
  const noisyTake = join(dir, 'voice-noisy.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'anoisesrc=d=3:c=white:a=0.05:r=44100',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
    '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', noisyTake], { stdio: 'ignore' });
  const segRms = (file: string, t0: number, t1: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    let sum = 0; let n = 0;
    for (let i = Math.floor(t0 * 44100); i < Math.floor(t1 * 44100); i++) {
      const v = pcm.readInt16LE(i * 2); sum += v * v; n++;
    }
    return Math.sqrt(sum / n);
  };
  const denoiseOut = async (
    voiceDenoise: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: noisyTake, voiceDenoise,
      outputPath: out, durationSeconds: 6, ratio: '9:16',
    });
    return out;
  };
  const denOffOut = await denoiseOut('off', 'voice-denoise-off.mp4');
  const denLightOut = await denoiseOut('light', 'voice-denoise-light.mp4');
  const denStrongOut = await denoiseOut('strong', 'voice-denoise-strong.mp4');
  const noiseOff = segRms(denOffOut, 0.5, 2.5);
  const noiseLight = segRms(denLightOut, 0.5, 2.5);
  const noiseStrong = segRms(denStrongOut, 0.5, 2.5);
  const toneOff = segRms(denOffOut, 3.5, 5.5);
  const toneStrong = segRms(denStrongOut, 3.5, 5.5);
  assert.ok(noiseLight < noiseOff * 0.7,
    `light denoise cuts noise RMS ${noiseOff} -> ${noiseLight}`);
  assert.ok(noiseStrong < noiseOff * 0.35,
    `strong denoise cuts noise RMS ${noiseOff} -> ${noiseStrong}`);
  assert.ok(toneStrong > toneOff * 0.8,
    `strong denoise keeps tone ${toneOff} -> ${toneStrong}`);
  // Real voice de-ess render: 3s of highpassed white noise (harsh
  // s/sh ess) then 3s of tone (speech stand-in) on a 6s clip. Light
  // must cut the ess RMS by at least 35%, strong by at least 60%,
  // and the tone must survive strong de-ess at near-full level.
  const essyTake = join(dir, 'voice-essy.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'anoisesrc=d=3:c=white:a=0.5:r=44100',
    '-f', 'lavfi', '-i', 'sine=frequency=200:duration=3',
    '-filter_complex',
    '[0:a]highpass=f=6000[ess];[ess][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', essyTake], { stdio: 'ignore' });
  const deessOut = async (
    voiceDeess: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: essyTake, voiceDeess,
      outputPath: out, durationSeconds: 6, ratio: '9:16',
    });
    return out;
  };
  const deessOffOut = await deessOut('off', 'voice-deess-off.mp4');
  const deessLightOut = await deessOut('light', 'voice-deess-light.mp4');
  const deessStrongOut = await deessOut('strong', 'voice-deess-strong.mp4');
  const essOff = segRms(deessOffOut, 0.5, 2.5);
  const essLight = segRms(deessLightOut, 0.5, 2.5);
  const essStrong = segRms(deessStrongOut, 0.5, 2.5);
  const deessToneOff = segRms(deessOffOut, 3.5, 5.5);
  const deessToneStrong = segRms(deessStrongOut, 3.5, 5.5);
  assert.ok(essLight < essOff * 0.65,
    `light de-ess cuts ess RMS ${essOff} -> ${essLight}`);
  assert.ok(essStrong < essOff * 0.4,
    `strong de-ess cuts ess RMS ${essOff} -> ${essStrong}`);
  assert.ok(deessToneStrong > deessToneOff * 0.8,
    `strong de-ess keeps tone ${deessToneOff} -> ${deessToneStrong}`);
  // Real voice warmth render: 3s of low 100Hz tone (voice body)
  // then 3s of 1kHz tone (speech band) on a 6s clip. Light must
  // lift the low RMS by at least 25%, strong by at least 70%, and
  // the speech band must stay near its off level under strong.
  const thinTake = join(dir, 'voice-thin.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=100:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', thinTake], { stdio: 'ignore' });
  const warmthOut = async (
    voiceWarmth: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: thinTake, voiceWarmth,
      outputPath: out, durationSeconds: 6, ratio: '9:16',
    });
    return out;
  };
  const warmthOffOut = await warmthOut('off', 'voice-warmth-off.mp4');
  const warmthLightOut = await warmthOut('light', 'voice-warmth-light.mp4');
  const warmthStrongOut = await warmthOut('strong', 'voice-warmth-strong.mp4');
  const lowOff = segRms(warmthOffOut, 0.5, 2.5);
  const lowLight = segRms(warmthLightOut, 0.5, 2.5);
  const lowStrong = segRms(warmthStrongOut, 0.5, 2.5);
  const speechOff = segRms(warmthOffOut, 3.5, 5.5);
  const speechStrong = segRms(warmthStrongOut, 3.5, 5.5);
  assert.ok(lowLight > lowOff * 1.25,
    `light warmth lifts low RMS ${lowOff} -> ${lowLight}`);
  assert.ok(lowStrong > lowOff * 1.7,
    `strong warmth lifts low RMS ${lowOff} -> ${lowStrong}`);
  assert.ok(speechStrong > speechOff * 0.85
    && speechStrong < speechOff * 1.15,
    `strong warmth keeps speech band ${speechOff} -> ${speechStrong}`);
  // Real voice body render: hollow take = 400Hz chest band +
  // 3000Hz top on a 3s clip. Light must lift the 400Hz band,
  // strong much harder, and the 3000Hz top survives.
  const hollowTake = join(dir, 'voice-hollow.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=400:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=3000:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', hollowTake], { stdio: 'ignore' });
  const vBodyOut = async (
    voiceBody: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: hollowTake, voiceBody,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const vBodyOffOut = await vBodyOut('off', 'voice-body-off.mp4');
  const vBodyLightOut = await vBodyOut('light', 'voice-body-light.mp4');
  const vBodyStrongOut = await vBodyOut('strong', 'voice-body-strong.mp4');
  const vBodyBandRaw = bandRms(vBodyOffOut, 400, 100);
  const vBodyBandLight = bandRms(vBodyLightOut, 400, 100);
  const vBodyBandStrong = bandRms(vBodyStrongOut, 400, 100);
  assert.ok(vBodyBandLight > vBodyBandRaw * 1.2,
    `light voice body lifts 400Hz ${vBodyBandRaw} -> ${vBodyBandLight}`);
  assert.ok(vBodyBandStrong > vBodyBandLight * 1.2,
    `strong voice body lifts 400Hz further ${vBodyBandLight} -> ${vBodyBandStrong}`);
  assert.ok(bandRms(vBodyStrongOut, 3000, 400) > bandRms(vBodyOffOut, 3000, 400) * 0.8,
    'voice top survives strong body');
  // Real voice brightness render: dull take = 10000Hz air band +
  // 1000Hz speech band on a 3s clip. Light must lift the 10kHz
  // band, strong much harder, and the 1kHz band survives.
  const dullTake = join(dir, 'voice-dull.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=10000:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', dullTake], { stdio: 'ignore' });
  const vBrightOut = async (
    voiceBrightness: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: dullTake, voiceBrightness,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const vBrightOffOut = await vBrightOut('off', 'voice-brightness-off.mp4');
  const vBrightLightOut = await vBrightOut('light', 'voice-brightness-light.mp4');
  const vBrightStrongOut = await vBrightOut('strong', 'voice-brightness-strong.mp4');
  const vBrightBandRaw = bandRms(vBrightOffOut, 10000, 1000);
  const vBrightBandLight = bandRms(vBrightLightOut, 10000, 1000);
  const vBrightBandStrong = bandRms(vBrightStrongOut, 10000, 1000);
  assert.ok(vBrightBandLight > vBrightBandRaw * 1.2,
    `light voice brightness lifts 10kHz ${vBrightBandRaw} -> ${vBrightBandLight}`);
  assert.ok(vBrightBandStrong > vBrightBandLight * 1.2,
    `strong voice brightness lifts 10kHz further ${vBrightBandLight} -> ${vBrightBandStrong}`);
  assert.ok(bandRms(vBrightStrongOut, 1000, 200) > bandRms(vBrightOffOut, 1000, 200) * 0.8,
    'speech band survives strong brightness');
  // Real voice softness render: harsh take = 12000Hz brittle band +
  // 1000Hz speech band on a 3s clip. Light must cut the 12kHz band,
  // strong much harder, and the 1kHz band survives.
  const harshTake = join(dir, 'voice-harsh.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=12000:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', harshTake], { stdio: 'ignore' });
  const vSoftOut = async (
    voiceSoftness: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: harshTake, voiceSoftness,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const vSoftOffOut = await vSoftOut('off', 'voice-softness-off.mp4');
  const vSoftLightOut = await vSoftOut('light', 'voice-softness-light.mp4');
  const vSoftStrongOut = await vSoftOut('strong', 'voice-softness-strong.mp4');
  const vSoftBandRaw = bandRms(vSoftOffOut, 12000, 1000);
  const vSoftBandLight = bandRms(vSoftLightOut, 12000, 1000);
  const vSoftBandStrong = bandRms(vSoftStrongOut, 12000, 1000);
  assert.ok(vSoftBandLight < vSoftBandRaw * 0.8,
    `light voice softness cuts 12kHz ${vSoftBandRaw} -> ${vSoftBandLight}`);
  assert.ok(vSoftBandStrong < vSoftBandLight * 0.8,
    `strong voice softness cuts 12kHz further ${vSoftBandLight} -> ${vSoftBandStrong}`);
  assert.ok(bandRms(vSoftStrongOut, 1000, 200) > bandRms(vSoftOffOut, 1000, 200) * 0.8,
    'speech band survives strong softness');
  // Real voice noise-gate render: 3s loud 1kHz tone (speech) then
  // 3s of the same tone 28dB down (room noise in a pause) on a 6s
  // clip. Light must cut the quiet RMS to under a third, strong
  // to under a tenth, and the loud part must stay near its level.
  const pauseTake = join(dir, 'voice-pause.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=3',
    '-filter_complex', '[0:a]volume=0.5[loud];[1:a]volume=0.02[quiet];[loud][quiet]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', pauseTake], { stdio: 'ignore' });
  const gateOut = async (
    voiceGate: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: pauseTake, voiceGate,
      outputPath: out, durationSeconds: 6, ratio: '9:16',
    });
    return out;
  };
  const gateOffOut = await gateOut('off', 'voice-gate-off.mp4');
  const gateLightOut = await gateOut('light', 'voice-gate-light.mp4');
  const gateStrongOut = await gateOut('strong', 'voice-gate-strong.mp4');
  const quietOff = segRms(gateOffOut, 3.5, 5.5);
  const quietLight = segRms(gateLightOut, 3.5, 5.5);
  const quietStrong = segRms(gateStrongOut, 3.5, 5.5);
  const loudOff = segRms(gateOffOut, 0.5, 2.5);
  const loudStrong = segRms(gateStrongOut, 0.5, 2.5);
  assert.ok(quietLight < quietOff * 0.35,
    `light gate cuts pause RMS ${quietOff} -> ${quietLight}`);
  assert.ok(quietStrong < quietOff * 0.1,
    `strong gate cuts pause RMS ${quietOff} -> ${quietStrong}`);
  assert.ok(loudStrong > loudOff * 0.85 && loudStrong < loudOff * 1.15,
    `strong gate keeps speech ${loudOff} -> ${loudStrong}`);
  // Real voice reverb render: 0.5s tone then silence on a 3s clip.
  // Dry tail must be silent, light tail audible but faint, strong
  // tail clearly louder, and the tone itself near its dry level.
  const dryTake = join(dir, 'voice-dry.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=2.5',
    '-filter_complex', '[0:a]volume=0.5[tone];[tone][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', dryTake], { stdio: 'ignore' });
  const reverbOut = async (
    voiceReverb: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: dryTake, voiceReverb,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const reverbOffOut = await reverbOut('off', 'voice-reverb-off.mp4');
  const reverbLightOut = await reverbOut('light', 'voice-reverb-light.mp4');
  const reverbStrongOut = await reverbOut('strong', 'voice-reverb-strong.mp4');
  const tailOff = segRms(reverbOffOut, 0.6, 1.1);
  const tailLight = segRms(reverbLightOut, 0.6, 1.1);
  const tailStrong = segRms(reverbStrongOut, 0.6, 1.1);
  const dryToneOff = segRms(reverbOffOut, 0.05, 0.45);
  const dryToneStrong = segRms(reverbStrongOut, 0.05, 0.45);
  assert.ok(tailLight > tailOff * 5 + 10,
    `light reverb tail audible ${tailOff} -> ${tailLight}`);
  assert.ok(tailStrong > tailLight * 2,
    `strong reverb tail louder ${tailLight} -> ${tailStrong}`);
  assert.ok(dryToneStrong > dryToneOff * 0.7 && dryToneStrong < dryToneOff * 1.4,
    `strong reverb keeps tone ${dryToneOff} -> ${dryToneStrong}`);
  // Real voice pitch render: 2s 440Hz tone on a 3s clip. Goertzel
  // power at candidate frequencies must peak at 440 (off), ~392
  // (lower, -2st), ~349 (deep, -4st) and ~494 (higher, +2st), and
  // the tone must still fill ~2s (length unchanged).
  const pitchTake = join(dir, 'voice-pitch-take.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=440:duration=2', '-af', 'volume=0.5', pitchTake],
    { stdio: 'ignore' });
  const goertzel = (file: string, freq: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    const w = 2 * Math.PI * freq / 44100; const coeff = 2 * Math.cos(w);
    let s0 = 0; let s1 = 0; let s2 = 0;
    for (let i = Math.floor(0.2 * 44100); i < Math.floor(1.8 * 44100); i++) {
      s0 = pcm.readInt16LE(i * 2) + coeff * s1 - s2; s2 = s1; s1 = s0;
    }
    return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
  };
  const pitchOut = async (
    voicePitch: 'off' | 'lower' | 'deep' | 'higher', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: pitchTake, voicePitch,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const pitchOffOut = await pitchOut('off', 'voice-pitch-off.mp4');
  const pitchLowerOut = await pitchOut('lower', 'voice-pitch-lower.mp4');
  const pitchDeepOut = await pitchOut('deep', 'voice-pitch-deep.mp4');
  const pitchHigherOut = await pitchOut('higher', 'voice-pitch-higher.mp4');
  assert.ok(goertzel(pitchOffOut, 440) > goertzel(pitchOffOut, 392) * 3,
    'pitch off stays at 440Hz');
  assert.ok(goertzel(pitchLowerOut, 392) > goertzel(pitchLowerOut, 440) * 3,
    'pitch lower moves 440 -> ~392Hz');
  assert.ok(goertzel(pitchDeepOut, 349) > goertzel(pitchDeepOut, 440) * 3,
    'pitch deep moves 440 -> ~349Hz');
  assert.ok(goertzel(pitchHigherOut, 494) > goertzel(pitchHigherOut, 440) * 3,
    'pitch higher moves 440 -> ~494Hz');
  assert.ok(segRms(pitchDeepOut, 1.6, 1.95) > segRms(pitchDeepOut, 2.3, 2.9) * 5 + 10,
    'pitch deep tone still ends near 2s, length unchanged');
  // Real music-start render: 3s silence then 3s tone as the bed on a
  // 7s clip at full volume. skip5 lands 2s into the tone, so the head
  // sounds, and the 1s remainder aloops so 5.5-6.5s still sounds
  // (a plain loop would replay the silent intro there). From the
  // start the head is the silent intro. Skipping past the end of a
  // short track renders silence instead of hanging.
  const musicBed = join(dir, 'music-bed.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=3',
    '-f', 'lavfi', '-i', 'sine=frequency=880:duration=3',
    '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[out]',
    '-map', '[out]', musicBed], { stdio: 'ignore' });
  const musicOut = async (musicStart: 'start' | 'skip5' | 'skip30', name: string) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: musicBed, musicVolume: 1, musicStart,
      outputPath: out, durationSeconds: 7, ratio: '9:16',
    });
    return out;
  };
  const skipOut = await musicOut('skip5', 'music-skip5.mp4');
  const fromStartOut = await musicOut('start', 'music-from-start.mp4');
  const pastEndOut = await musicOut('skip30', 'music-past-end.mp4');
  assert.ok(segPeak(skipOut, 0.2, 0.9) > 1000,
    `skipped intro, tone at head, peak ${segPeak(skipOut, 0.2, 0.9)}`);
  assert.ok(segPeak(skipOut, 5.5, 6.5) > 1000,
    `remainder loops without intro, peak ${segPeak(skipOut, 5.5, 6.5)}`);
  assert.ok(segPeak(fromStartOut, 0.2, 0.9) < 100,
    `from-start head is silent intro, peak ${segPeak(fromStartOut, 0.2, 0.9)}`);
  assert.ok(segPeak(pastEndOut, 0.2, 6.5) < 100,
    `skip past end is silence, peak ${segPeak(pastEndOut, 0.2, 6.5)}`);
  // Real music-softness render: bright 12kHz + body 500Hz as the bed
  // on a 3s clip at full volume. Light must cut the 12kHz band hard,
  // strong much harder, and the 500Hz body must survive both.
  const brightBed = join(dir, 'music-bright.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=12000:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.5[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', brightBed], { stdio: 'ignore' });
  const softOut = async (
    musicSoftness: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: brightBed, musicVolume: 1, musicSoftness,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const softOffOut = await softOut('off', 'music-soft-off.mp4');
  const softLightOut = await softOut('light', 'music-soft-light.mp4');
  const softStrongOut = await softOut('strong', 'music-soft-strong.mp4');
  const brightRaw = bandRms(softOffOut, 12000, 400);
  const brightLight = bandRms(softLightOut, 12000, 400);
  const brightStrong = bandRms(softStrongOut, 12000, 400);
  assert.ok(brightLight < brightRaw * 0.6,
    `light softness cuts 12kHz ${brightRaw} -> ${brightLight}`);
  assert.ok(brightStrong < brightLight * 0.4,
    `strong softness cuts 12kHz further ${brightLight} -> ${brightStrong}`);
  assert.ok(bandRms(softStrongOut, 500, 100) > bandRms(softOffOut, 500, 100) * 0.8,
    'music body survives strong softness');
  // Real music-bass render: sub 50Hz + body 500Hz as the bed on a 3s
  // clip at full volume. Light must cut the 50Hz band, strong much
  // harder, and the 500Hz body must survive both.
  const bassBed = join(dir, 'music-bass.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=50:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.5[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', bassBed], { stdio: 'ignore' });
  const bassOut = async (
    musicBass: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: bassBed, musicVolume: 1, musicBass,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const bassOffOut = await bassOut('off', 'music-bass-off.mp4');
  const bassLightOut = await bassOut('light', 'music-bass-light.mp4');
  const bassStrongOut = await bassOut('strong', 'music-bass-strong.mp4');
  const subRaw = bandRms(bassOffOut, 50, 20);
  const subLight = bandRms(bassLightOut, 50, 20);
  const subStrong = bandRms(bassStrongOut, 50, 20);
  assert.ok(subLight < subRaw * 0.6,
    `light bass cut cuts 50Hz ${subRaw} -> ${subLight}`);
  assert.ok(subStrong < subLight * 0.4,
    `strong bass cut cuts 50Hz further ${subLight} -> ${subStrong}`);
  assert.ok(bandRms(bassStrongOut, 500, 100) > bandRms(bassOffOut, 500, 100) * 0.8,
    'music body survives strong bass cut');
  // Real music voice-space render: speech-band 2500Hz + body 500Hz as
  // the bed on a 3s clip at full volume. Light must dip the 2500Hz
  // band, strong much harder, and the 500Hz body must survive both.
  const midBed = join(dir, 'music-mid.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=2500:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.5[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', midBed], { stdio: 'ignore' });
  const midOut = async (
    musicMid: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: midBed, musicVolume: 1, musicMid,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const midOffOut = await midOut('off', 'music-mid-off.mp4');
  const midLightOut = await midOut('light', 'music-mid-light.mp4');
  const midStrongOut = await midOut('strong', 'music-mid-strong.mp4');
  const midBandRaw = bandRms(midOffOut, 2500, 400);
  const midBandLight = bandRms(midLightOut, 2500, 400);
  const midBandStrong = bandRms(midStrongOut, 2500, 400);
  assert.ok(midBandLight < midBandRaw * 0.75,
    `light voice space dips 2500Hz ${midBandRaw} -> ${midBandLight}`);
  assert.ok(midBandStrong < midBandLight * 0.75,
    `strong voice space dips 2500Hz further ${midBandLight} -> ${midBandStrong}`);
  assert.ok(bandRms(midStrongOut, 500, 100) > bandRms(midOffOut, 500, 100) * 0.8,
    'music body survives strong voice space');
  // Real music brightness render: dull bed = 8000Hz sparkle + 500Hz
  // body on a 3s clip at full volume. Light must lift the 8000Hz
  // band, strong much harder, and the 500Hz body must survive both.
  const musBrightBed = join(dir, 'music-bright.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=8000:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', musBrightBed], { stdio: 'ignore' });
  const musBrightOut = async (
    musicBrightness: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: musBrightBed, musicVolume: 1, musicBrightness,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const musBrightOffOut = await musBrightOut('off', 'music-bright-off.mp4');
  const musBrightLightOut = await musBrightOut('light', 'music-bright-light.mp4');
  const musBrightStrongOut = await musBrightOut('strong', 'music-bright-strong.mp4');
  const musBrightBandRaw = bandRms(musBrightOffOut, 8000, 1000);
  const musBrightBandLight = bandRms(musBrightLightOut, 8000, 1000);
  const musBrightBandStrong = bandRms(musBrightStrongOut, 8000, 1000);
  assert.ok(musBrightBandLight > musBrightBandRaw * 1.2,
    `light brightness lifts 8000Hz ${musBrightBandRaw} -> ${musBrightBandLight}`);
  assert.ok(musBrightBandStrong > musBrightBandLight * 1.2,
    `strong brightness lifts 8000Hz further ${musBrightBandLight} -> ${musBrightBandStrong}`);
  assert.ok(bandRms(musBrightStrongOut, 500, 100) > bandRms(musBrightOffOut, 500, 100) * 0.8,
    'music body survives strong brightness');
  // Real music warmth render: thin bed = 100Hz body + 500Hz top on
  // a 3s clip at full volume. Light must lift the 100Hz band,
  // strong much harder, and the 500Hz top must survive both.
  const musWarmBed = join(dir, 'music-warm.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=100:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', musWarmBed], { stdio: 'ignore' });
  const musWarmOut = async (
    musicWarmth: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: musWarmBed, musicVolume: 1, musicWarmth,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const musWarmOffOut = await musWarmOut('off', 'music-warm-off.mp4');
  const musWarmLightOut = await musWarmOut('light', 'music-warm-light.mp4');
  const musWarmStrongOut = await musWarmOut('strong', 'music-warm-strong.mp4');
  const musWarmBandRaw = bandRms(musWarmOffOut, 100, 60);
  const musWarmBandLight = bandRms(musWarmLightOut, 100, 60);
  const musWarmBandStrong = bandRms(musWarmStrongOut, 100, 60);
  assert.ok(musWarmBandLight > musWarmBandRaw * 1.2,
    `light warmth lifts 100Hz ${musWarmBandRaw} -> ${musWarmBandLight}`);
  assert.ok(musWarmBandStrong > musWarmBandLight * 1.2,
    `strong warmth lifts 100Hz further ${musWarmBandLight} -> ${musWarmBandStrong}`);
  assert.ok(bandRms(musWarmStrongOut, 500, 100) > bandRms(musWarmOffOut, 500, 100) * 0.8,
    'music top survives strong warmth');
  // Real music presence render: buried bed = 2500Hz presence band +
  // 500Hz body on a 3s clip at full volume. Light must lift the
  // 2500Hz band, strong much harder, and the 500Hz body survives.
  const musPresBed = join(dir, 'music-presence.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=2500:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=500:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', musPresBed], { stdio: 'ignore' });
  const musPresOut = async (
    musicPresence: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: musPresBed, musicVolume: 1, musicPresence,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const musPresOffOut = await musPresOut('off', 'music-presence-off.mp4');
  const musPresLightOut = await musPresOut('light', 'music-presence-light.mp4');
  const musPresStrongOut = await musPresOut('strong', 'music-presence-strong.mp4');
  const musPresBandRaw = bandRms(musPresOffOut, 2500, 400);
  const musPresBandLight = bandRms(musPresLightOut, 2500, 400);
  const musPresBandStrong = bandRms(musPresStrongOut, 2500, 400);
  assert.ok(musPresBandLight > musPresBandRaw * 1.2,
    `light presence lifts 2500Hz ${musPresBandRaw} -> ${musPresBandLight}`);
  assert.ok(musPresBandStrong > musPresBandLight * 1.2,
    `strong presence lifts 2500Hz further ${musPresBandLight} -> ${musPresBandStrong}`);
  assert.ok(bandRms(musPresStrongOut, 500, 100) > bandRms(musPresOffOut, 500, 100) * 0.8,
    'music body survives strong presence');
  // Real music body render: hollow bed = 400Hz low-mid band +
  // 3000Hz top on a 3s clip at full volume. Light must lift the
  // 400Hz band, strong much harder, and the 3000Hz top survives.
  const musBodyBed = join(dir, 'music-body.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=400:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=3000:duration=3',
    '-filter_complex', '[0:a]volume=0.3[a];[1:a]volume=0.5[b];[a][b]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', musBodyBed], { stdio: 'ignore' });
  const musBodyOut = async (
    musicBody: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: musBodyBed, musicVolume: 1, musicBody,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const musBodyOffOut = await musBodyOut('off', 'music-body-off.mp4');
  const musBodyLightOut = await musBodyOut('light', 'music-body-light.mp4');
  const musBodyStrongOut = await musBodyOut('strong', 'music-body-strong.mp4');
  const musBodyBandRaw = bandRms(musBodyOffOut, 400, 100);
  const musBodyBandLight = bandRms(musBodyLightOut, 400, 100);
  const musBodyBandStrong = bandRms(musBodyStrongOut, 400, 100);
  assert.ok(musBodyBandLight > musBodyBandRaw * 1.2,
    `light body lifts 400Hz ${musBodyBandRaw} -> ${musBodyBandLight}`);
  assert.ok(musBodyBandStrong > musBodyBandLight * 1.2,
    `strong body lifts 400Hz further ${musBodyBandLight} -> ${musBodyBandStrong}`);
  assert.ok(bandRms(musBodyStrongOut, 3000, 400) > bandRms(musBodyOffOut, 3000, 400) * 0.8,
    'music top survives strong body');
  // Real music stereo-width render: a hard-left 500Hz bed on a 3s
  // clip at full volume. Light must shrink the side (L-R) signal,
  // strong much harder, and the mono body must survive both (centre
  // content is untouched by crossfeed).
  const widthBed = join(dir, 'music-width.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*500*t)|0:s=44100:d=3',
    widthBed], { stdio: 'ignore' });
  const sideRms = (file: string) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-i', file, '-vn',
      '-af', 'pan=mono|c0=0.5*c0-0.5*c1,bandpass=f=500:w=100',
      '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    let sum = 0; const n = Math.floor(pcm.length / 2);
    for (let i = 4410; i < n; i++) { const v = pcm.readInt16LE(i * 2); sum += v * v; }
    return Math.sqrt(sum / Math.max(1, n - 4410));
  };
  const widthOut = async (
    musicWidth: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: widthBed, musicVolume: 1, musicWidth,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const widthOffOut = await widthOut('off', 'music-width-off.mp4');
  const widthLightOut = await widthOut('light', 'music-width-light.mp4');
  const widthStrongOut = await widthOut('strong', 'music-width-strong.mp4');
  const sideRaw = sideRms(widthOffOut);
  const sideLight = sideRms(widthLightOut);
  const sideStrong = sideRms(widthStrongOut);
  assert.ok(sideLight < sideRaw * 0.65,
    `light narrowing shrinks side signal ${sideRaw} -> ${sideLight}`);
  assert.ok(sideStrong < sideLight * 0.5,
    `strong narrowing shrinks side further ${sideLight} -> ${sideStrong}`);
  assert.ok(bandRms(widthStrongOut, 500, 100) > bandRms(widthOffOut, 500, 100) * 0.8,
    'music body survives strong narrowing');
  // Real music-fade render: a steady 500Hz bed on a 4s clip at full
  // volume. None must be loud from the first 0.2s, long (2s cap)
  // must start far quieter and end far quieter, and the middle must
  // survive both.
  const fadeBed = join(dir, 'music-fade.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=44100:duration=4',
    '-af', 'volume=0.5', fadeBed], { stdio: 'ignore' });
  const windowRms = (file: string, start: number, seconds: number) => {
    const pcm = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', String(start), '-t', String(seconds), '-i', file, '-vn',
      '-af', 'bandpass=f=500:w=100', '-ac', '1', '-ar', '44100', '-f', 's16le', '-',
    ], { maxBuffer: 8 * 1024 * 1024 });
    let sum = 0; const n = Math.floor(pcm.length / 2);
    for (let i = 0; i < n; i++) { const v = pcm.readInt16LE(i * 2); sum += v * v; }
    return Math.sqrt(sum / Math.max(1, n));
  };
  const musicFadeOut = async (
    musicFade: 'none' | 'long', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: fadeBed, musicVolume: 1, musicFade,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const fadeNoneOut = await musicFadeOut('none', 'music-fade-none.mp4');
  const fadeLongOut = await musicFadeOut('long', 'music-fade-long.mp4');
  assert.ok(windowRms(fadeLongOut, 0, 0.2) < windowRms(fadeNoneOut, 0, 0.2) * 0.3,
    `long fade starts quiet ${windowRms(fadeNoneOut, 0, 0.2)} -> ${windowRms(fadeLongOut, 0, 0.2)}`);
  assert.ok(windowRms(fadeLongOut, 3.8, 0.2) < windowRms(fadeNoneOut, 3.8, 0.2) * 0.3,
    `long fade ends quiet ${windowRms(fadeNoneOut, 3.8, 0.2)} -> ${windowRms(fadeLongOut, 3.8, 0.2)}`);
  assert.ok(windowRms(fadeLongOut, 1.9, 0.2) > windowRms(fadeNoneOut, 1.9, 0.2) * 0.8,
    'music middle survives long fade');
  // Real music-normalize render: a very quiet 500Hz bed at full
  // volume must come up far louder with normalize on, while the
  // same bed off stays quiet.
  const quietBed = join(dir, 'music-quiet.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=44100:duration=4',
    '-af', 'volume=0.02', quietBed], { stdio: 'ignore' });
  const musicNormOut = async (musicNormalize: boolean, name: string) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: quietBed, musicVolume: 1, musicFade: 'none', musicNormalize,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const normOffOut = await musicNormOut(false, 'music-norm-off.mp4');
  const normOnOut = await musicNormOut(true, 'music-norm-on.mp4');
  assert.ok(bandRms(normOnOut, 500, 100) > bandRms(normOffOut, 500, 100) * 4,
    `quiet bed lifted ${bandRms(normOffOut, 500, 100)} -> ${bandRms(normOnOut, 500, 100)}`);
  // Real music-compression render: a 500Hz bed that is quiet for
  // 2s then loud for 2s; compression must pull the quiet/loud gap
  // closer (quiet up, ratio down) at light and more at strong.
  const swingBed = join(dir, 'music-swing.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=44100:duration=4',
    '-af', "volume='if(lt(t,2),1,6)':eval=frame", swingBed], { stdio: 'ignore' });
  const musicCompOut = async (
    musicCompression: 'off' | 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: swingBed, musicVolume: 1, musicFade: 'none', musicCompression,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const gap = (file: string) =>
    windowRms(file, 2.5, 1) / Math.max(1, windowRms(file, 0.5, 1));
  const bedCompOffOut = await musicCompOut('off', 'music-comp-off.mp4');
  const bedCompLightOut = await musicCompOut('light', 'music-comp-light.mp4');
  const bedCompStrongOut = await musicCompOut('strong', 'music-comp-strong.mp4');
  assert.ok(windowRms(bedCompStrongOut, 0.5, 1) > windowRms(bedCompOffOut, 0.5, 1) * 1.5,
    `quiet part lifted ${windowRms(bedCompOffOut, 0.5, 1)} -> ${windowRms(bedCompStrongOut, 0.5, 1)}`);
  assert.ok(gap(bedCompLightOut) < gap(bedCompOffOut) * 0.8,
    `light gap ${gap(bedCompOffOut)} -> ${gap(bedCompLightOut)}`);
  assert.ok(gap(bedCompStrongOut) < gap(bedCompLightOut) * 0.8,
    `strong gap ${gap(bedCompLightOut)} -> ${gap(bedCompStrongOut)}`);
  // Real music-tempo render: a 500Hz bed loud for its first 2s then
  // quiet; at fastest (1.25x) the loud part must end at 1.6s (quiet
  // by 1.7s, where normal is still loud), at slower (0.9x) it must
  // run to ~2.2s (still loud at 2.05s, where normal is quiet), and
  // the clip stays 4s with music to the end.
  const stepBed = join(dir, 'music-step.wav');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=44100:duration=6',
    '-af', "volume='if(lt(t,2),6,0.3)':eval=frame", stepBed], { stdio: 'ignore' });
  const musicTempoOut = async (
    musicTempo: 'slower' | 'normal' | 'fastest', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: stepBed, musicVolume: 1, musicFade: 'none', musicTempo,
      outputPath: out, durationSeconds: 4, ratio: '9:16',
    });
    return out;
  };
  const tempoNormalOut = await musicTempoOut('normal', 'music-tempo-normal.mp4');
  const tempoFastOut = await musicTempoOut('fastest', 'music-tempo-fastest.mp4');
  const tempoSlowOut = await musicTempoOut('slower', 'music-tempo-slower.mp4');
  assert.ok(windowRms(tempoFastOut, 1.7, 0.2) < windowRms(tempoNormalOut, 1.7, 0.2) * 0.3,
    `fastest loud part ends early ${windowRms(tempoNormalOut, 1.7, 0.2)} -> ${windowRms(tempoFastOut, 1.7, 0.2)}`);
  assert.ok(windowRms(tempoSlowOut, 2.05, 0.15) > windowRms(tempoNormalOut, 2.05, 0.15) * 3,
    `slower loud part runs long ${windowRms(tempoNormalOut, 2.05, 0.15)} -> ${windowRms(tempoSlowOut, 2.05, 0.15)}`);
  assert.ok(windowRms(tempoFastOut, 3.7, 0.2) > 100,
    `fastest bed still covers the clip end ${windowRms(tempoFastOut, 3.7, 0.2)}`);
  // Real music-pitch render: 440Hz bed on a 3s clip. Goertzel power
  // must peak at 440 (off), ~349 (deep, -4st) and ~494 (higher,
  // +2st), and the bed must still cover the clip end (length and
  // tempo unchanged).
  const pitchBed = join(dir, 'music-pitch-bed.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=440:sample_rate=44100:duration=6',
    '-af', 'volume=0.5', pitchBed], { stdio: 'ignore' });
  const musicPitchOut = async (
    musicPitch: 'off' | 'deep' | 'higher', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: pitchBed, musicVolume: 1, musicFade: 'none', musicPitch,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const bedPitchOffOut = await musicPitchOut('off', 'music-pitch-off.mp4');
  const bedPitchDeepOut = await musicPitchOut('deep', 'music-pitch-deep.mp4');
  const bedPitchHigherOut = await musicPitchOut('higher', 'music-pitch-higher.mp4');
  assert.ok(goertzel(bedPitchOffOut, 440) > goertzel(bedPitchOffOut, 349) * 3,
    'music pitch off stays at 440Hz');
  assert.ok(goertzel(bedPitchDeepOut, 349) > goertzel(bedPitchDeepOut, 440) * 3,
    'music pitch deep moves 440 -> ~349Hz');
  assert.ok(goertzel(bedPitchHigherOut, 494) > goertzel(bedPitchHigherOut, 440) * 3,
    'music pitch higher moves 440 -> ~494Hz');
  assert.ok(windowRms(bedPitchDeepOut, 2.7, 0.2) > 10,
    `deep bed still covers the clip end ${windowRms(bedPitchDeepOut, 2.7, 0.2)}`);
  // Real music-reverb render: a 0.3s burst then silence (6s bed, so
  // the loop never wraps inside the 3s clip). Off must be silent
  // right after the burst; strong must leave an audible echo tail.
  const reverbBed = join(dir, 'music-reverb-bed.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=500:sample_rate=44100:duration=6',
    '-af', 'volume=0.8,volume=enable=lt(t\\,0.3):volume=1,volume=enable=gte(t\\,0.3):volume=0',
    reverbBed], { stdio: 'ignore' });
  const musicReverbOut = async (
    musicReverb: 'off' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: reverbBed, musicVolume: 1, musicFade: 'none', musicReverb,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const bedReverbOffOut = await musicReverbOut('off', 'music-reverb-off.mp4');
  const bedReverbStrongOut = await musicReverbOut('strong', 'music-reverb-strong.mp4');
  assert.ok(windowRms(bedReverbOffOut, 0.45, 0.3) < 50,
    `music reverb off is silent after the burst ${windowRms(bedReverbOffOut, 0.45, 0.3)}`);
  assert.ok(windowRms(bedReverbStrongOut, 0.45, 0.3) > 100,
    `music reverb strong leaves an echo tail ${windowRms(bedReverbStrongOut, 0.45, 0.3)}`);
  assert.ok(windowRms(bedReverbStrongOut, 2.5, 0.3) < 50,
    `music reverb tail dies out ${windowRms(bedReverbStrongOut, 2.5, 0.3)}`);
  // Real music-delay render: constant 500Hz bed (windowRms bandpass
  // centre) on a 3s clip, no fade. None must sound from the first
  // window; one-second delay must be silent for the first second,
  // sound after it, and still cover the clip end (re-trimmed, not
  // pushed past it).
  const delayBed = join(dir, 'music-delay-bed.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=500:sample_rate=44100:duration=6',
    '-af', 'volume=0.8', delayBed], { stdio: 'ignore' });
  const musicDelayOut = async (
    musicDelay: 'none' | 'one', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      musicPath: delayBed, musicVolume: 1, musicFade: 'none', musicDelay,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const bedDelayNoneOut = await musicDelayOut('none', 'music-delay-none.mp4');
  const bedDelayOneOut = await musicDelayOut('one', 'music-delay-one.mp4');
  assert.ok(windowRms(bedDelayNoneOut, 0.1, 0.5) > 100,
    `music delay none sounds at once ${windowRms(bedDelayNoneOut, 0.1, 0.5)}`);
  assert.ok(windowRms(bedDelayOneOut, 0.1, 0.7) < 50,
    `music delay one is silent first ${windowRms(bedDelayOneOut, 0.1, 0.7)}`);
  assert.ok(windowRms(bedDelayOneOut, 1.3, 0.5) > 100,
    `music delay one enters after a second ${windowRms(bedDelayOneOut, 1.3, 0.5)}`);
  assert.ok(windowRms(bedDelayOneOut, 2.7, 0.2) > 100,
    `delayed bed still covers the clip end ${windowRms(bedDelayOneOut, 2.7, 0.2)}`);
  // Real ducking-strength render: loud 2kHz voice over a constant
  // 500Hz bed (windowRms band), ducking on, no fade. Strong must
  // push the bed far below light while the voice is sounding.
  const duckVoice = join(dir, 'duck-voice.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi',
    '-i', 'sine=frequency=2000:sample_rate=44100:duration=6',
    '-af', 'volume=0.5', duckVoice], { stdio: 'ignore' });
  const duckStrengthOut = async (
    musicDuckingStrength: 'light' | 'strong', name: string,
  ) => {
    const out = join(dir, name);
    await renderMotionSequence({
      scenes: [{ inputPath: stills[0], motion: 'zoom-in' }],
      audioPath: duckVoice, musicPath: delayBed,
      musicVolume: 1, musicFade: 'none', musicDucking: true,
      musicDuckingStrength,
      outputPath: out, durationSeconds: 3, ratio: '9:16',
    });
    return out;
  };
  const duckLightOut = await duckStrengthOut('light', 'duck-light.mp4');
  const duckStrongOut = await duckStrengthOut('strong', 'duck-strong.mp4');
  assert.ok(windowRms(duckLightOut, 1, 1) > 50,
    `light ducking keeps some bed ${windowRms(duckLightOut, 1, 1)}`);
  assert.ok(windowRms(duckStrongOut, 1, 1) < windowRms(duckLightOut, 1, 1) * 0.5,
    `strong ducking pushes bed below light ${windowRms(duckLightOut, 1, 1)} -> ${windowRms(duckStrongOut, 1, 1)}`);
  // Real transition renders: fade-to-black and slide join the same
  // 2s+2s scenes into the same 3.5s clip (timing unchanged).
  for (const transition of ['fadeblack', 'slideleft'] as const) {
    const trOut = join(dir, `${transition}.mp4`);
    await renderMotionSequence({
      scenes: [
        { inputPath: stills[0], motion: 'zoom-in' },
        { inputPath: stills[2], motion: 'zoom-out' },
      ],
      outputPath: trOut, durationSeconds: 2, ratio: '9:16', transition,
    });
    const trDur = Number((JSON.parse(execFileSync(ffprobeBin(), [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', trOut,
    ], { encoding: 'utf8' })) as { format: { duration: string } }).format.duration);
    assert.ok(trDur > 3.3 && trDur < 3.7, `${transition} duration ${trDur}`);
  }
  // Real slow-transition render: 2s+2s with a 0.8s overlap = 3.2s clip.
  const slowOut = join(dir, 'slow.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in', caption: 'أول' },
      { inputPath: stills[2], motion: 'zoom-out', caption: 'تاني' },
    ],
    outputPath: slowOut, durationSeconds: 2, ratio: '9:16', transitionSpeed: 'slow',
  });
  const slowDur = Number((JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', slowOut,
  ], { encoding: 'utf8' })) as { format: { duration: string } }).format.duration);
  assert.ok(slowDur > 3.0 && slowDur < 3.4, `slow transition duration ${slowDur}`);
  // Real logo render: white logo at 50% opacity, top-right, over a red
  // still — the top-right corner must brighten well past plain red
  // (gray ~76) while the opposite corner stays red.
  const logoImg = join(dir, 'logo.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=white:size=200x200',
    '-frames:v', '1', logoImg], { stdio: 'ignore' });
  const logoOut = join(dir, 'logo.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in', caption: 'شورتس' }],
    outputPath: logoOut, durationSeconds: 2, ratio: '9:16',
    logoPath: logoImg, logoPosition: 'top-right', logoSize: 'medium', logoOpacity: 0.5,
  });
  const cornerMean = (x: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '1', '-i', logoOut, '-frames:v', '1',
      '-vf', `crop=80:80:${x}:40,format=gray`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    return raw.reduce((sum, px) => sum + px, 0) / raw.length;
  };
  assert.ok(cornerMean(600) > 130, `logo corner mean ${cornerMean(600)}`);
  assert.ok(cornerMean(40) < 100, `plain corner mean ${cornerMean(40)}`);
  // Real high-quality render: 9:16 must probe back at 1080x1920.
  const highOut = join(dir, 'high.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in', caption: 'جودة عالية' }],
    outputPath: highOut, durationSeconds: 2, ratio: '9:16', quality: 'high',
  });
  const highProbe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'json', highOut,
  ], { encoding: 'utf8' })) as { streams: { width: number; height: number }[] };
  assert.deepEqual(
    [highProbe.streams[0].width, highProbe.streams[0].height], [1080, 1920]);
  // Real 4:5 feed render: high quality must probe back at 1080x1350.
  const feedOut = join(dir, 'feed-4x5.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in', caption: 'منشور فيسبوك' }],
    outputPath: feedOut, durationSeconds: 1, ratio: '4:5', quality: 'high',
  });
  const feedProbe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'json', feedOut,
  ], { encoding: 'utf8' })) as { streams: { width: number; height: number }[] };
  assert.deepEqual(
    [feedProbe.streams[0].width, feedProbe.streams[0].height], [1080, 1350]);
  // Real clip-fade render: first/last frames near black, middle bright
  // (red still), proving fade in/out over the finished frame.
  const fadeOut = join(dir, 'fade.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: stills[0], motion: 'zoom-in', caption: 'تلاشي' }],
    outputPath: fadeOut, durationSeconds: 2, ratio: '9:16', clipFade: 'black',
  });
  const frameMean = (at: string) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', fadeOut, '-frames:v', '1',
      '-vf', 'crop=200:200:260:100,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    return raw.reduce((sum, px) => sum + px, 0) / raw.length;
  };
  assert.ok(frameMean('0') < 25, `fade-in first frame ${frameMean('0')}`);
  assert.ok(frameMean('1') > 50, `mid frame ${frameMean('1')}`);
  assert.ok(frameMean('1.95') < 25, `fade-out last frame ${frameMean('1.95')}`);
  // Real vertical-pan + static renders over a black-top/white-bottom
  // still: the black/white boundary crosses the middle band, so pan-up
  // brightens it (white half rises), pan-down darkens it, static stays.
  const halfImg = join(dir, 'half.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=black:size=800x800',
    '-vf', 'drawbox=x=0:y=400:w=800:h=400:color=white:t=fill',
    '-frames:v', '1', halfImg], { stdio: 'ignore' });
  const topBandMean = (file: string, at: string) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', file, '-frames:v', '1',
      '-vf', 'crop=720:100:0:560,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    return raw.reduce((sum, px) => sum + px, 0) / raw.length;
  };
  for (const [motion, brighter] of [['pan-up', true], ['pan-down', false]] as const) {
    const panOut = join(dir, `${motion}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: halfImg, motion }],
      outputPath: panOut, durationSeconds: 2, ratio: '9:16',
    });
    const start = topBandMean(panOut, '0');
    const end = topBandMean(panOut, '1.9');
    assert.ok(brighter ? end > start + 20 : end < start - 20,
      `${motion} middle band ${start} -> ${end}`);
  }
  const staticOut = join(dir, 'static.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: halfImg, motion: 'static' }],
    outputPath: staticOut, durationSeconds: 2, ratio: '9:16',
  });
  assert.ok(Math.abs(topBandMean(staticOut, '1.9') - topBandMean(staticOut, '0')) < 5,
    'static frame must not move');
  // Real motion-intensity renders: zoom-in on a white centre square over
  // black. The square's area (so the frame mean) grows with zoom^2, so
  // the strong end frame must brighten far more from its start than the
  // subtle one (1.8^2 vs 1.25^2), from identical start frames.
  const centreImg = join(dir, 'centre.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=black:size=800x800',
    '-vf', 'drawbox=x=300:y=300:w=200:h=200:color=white:t=fill',
    '-frames:v', '1', centreImg], { stdio: 'ignore' });
  const frameMeanAt = (file: string, at: string) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', file, '-frames:v', '1',
      '-vf', 'format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 4 * 1024 * 1024 });
    return raw.reduce((sum, px) => sum + px, 0) / raw.length;
  };
  const intensityMeans: Record<string, { start: number; end: number }> = {};
  for (const motionIntensity of ['subtle', 'strong'] as const) {
    const intensityOut = join(dir, `intensity-${motionIntensity}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: centreImg, motion: 'zoom-in' }],
      outputPath: intensityOut, durationSeconds: 2, ratio: '9:16', motionIntensity,
    });
    intensityMeans[motionIntensity] = {
      start: frameMeanAt(intensityOut, '0'),
      end: frameMeanAt(intensityOut, '1.9'),
    };
  }
  const subtleGain = intensityMeans.subtle.end - intensityMeans.subtle.start;
  const strongGain = intensityMeans.strong.end - intensityMeans.strong.start;
  assert.ok(Math.abs(intensityMeans.strong.start - intensityMeans.subtle.start) < 5,
    `intensity start frames match ${intensityMeans.subtle.start}/${intensityMeans.strong.start}`);
  assert.ok(subtleGain > 5, `subtle zoom still moves (gain ${subtleGain})`);
  assert.ok(strongGain > subtleGain * 1.8,
    `strong gain ${strongGain} vs subtle gain ${subtleGain}`);
  // Real frame-rate renders: two 2s scenes at 24 and 60 fps must probe
  // back at that rate (xfade included) with the same 3.5s duration.
  for (const frameRate of [24, 60] as const) {
    const fpsOut = join(dir, `fps-${frameRate}.mp4`);
    await renderMotionSequence({
      scenes: [
        { inputPath: stills[0], motion: 'zoom-in' },
        { inputPath: stills[1], motion: 'pan-left' },
      ],
      outputPath: fpsOut, durationSeconds: 2, ratio: '9:16', frameRate,
    });
    const fpsProbe = JSON.parse(execFileSync(ffprobeBin(), [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=avg_frame_rate,nb_frames',
      '-show_entries', 'format=duration', '-of', 'json', fpsOut,
    ], { encoding: 'utf8' })) as {
      streams: { avg_frame_rate: string; nb_frames?: string }[];
      format: { duration: string };
    };
    const [num, den] = fpsProbe.streams[0].avg_frame_rate.split('/').map(Number);
    assert.ok(Math.abs(num / den - frameRate) < 0.6,
      `${frameRate}fps render probes ${fpsProbe.streams[0].avg_frame_rate}`);
    const fpsDur = Number(fpsProbe.format.duration);
    assert.ok(fpsDur > 3.3 && fpsDur < 3.7, `${frameRate}fps duration ${fpsDur}`);
  }
  // Real image-fit renders: a wide red still (1600x400) in a 9:16 frame.
  // bars -> top band black, centre red; blur -> top band darkened red
  // (not black), centre red; two blur scenes prove split labels.
  const wideImg = join(dir, 'wide.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=red:size=1600x400',
    '-frames:v', '1', wideImg], { stdio: 'ignore' });
  const bandMean = (file: string, y: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1',
      '-vf', `crop=720:80:0:${y},format=gray`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    return raw.reduce((sum, px) => sum + px, 0) / raw.length;
  };
  for (const [imageFit, topOk] of [
    ['bars', (m: number) => m < 20],
    ['blur', (m: number) => m > 40],
  ] as const) {
    const fitOut = join(dir, `fit-${imageFit}.mp4`);
    await renderMotionSequence({
      scenes: [
        { inputPath: wideImg, motion: 'static' },
        { inputPath: wideImg, motion: 'static' },
      ],
      outputPath: fitOut, durationSeconds: 1, ratio: '9:16', imageFit,
    });
    assert.ok(topOk(bandMean(fitOut, 20)),
      `${imageFit} top band ${bandMean(fitOut, 20)}`);
    assert.ok(bandMean(fitOut, 600) > 50,
      `${imageFit} centre band ${bandMean(fitOut, 600)} (red image)`);
  }
  // Real crop-focus renders: tall still (400x1600, top half red,
  // bottom half blue) into 16:9 — focus top keeps red, bottom blue,
  // centre straddles both.
  const tallImg = join(dir, 'tall.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=red:size=400x800',
    '-f', 'lavfi', '-i', 'color=c=blue:size=400x800',
    '-filter_complex', '[0][1]vstack', '-frames:v', '1', tallImg], { stdio: 'ignore' });
  const channelMean = (file: string, channel: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1',
      '-vf', 'crop=200:200:540:260,format=rgb24', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let sum = 0; let n = 0;
    for (let i = channel; i < raw.length; i += 3) { sum += raw[i]; n++; }
    return sum / n;
  };
  for (const [cropFocus, redOk] of [
    ['top', true], ['bottom', false],
  ] as const) {
    const focusOut = join(dir, `focus-${cropFocus}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: tallImg, motion: 'static' }],
      outputPath: focusOut, durationSeconds: 1, ratio: '16:9', cropFocus,
    });
    const red = channelMean(focusOut, 0);
    const blue = channelMean(focusOut, 2);
    assert.ok(redOk ? red > 150 && blue < 80 : blue > 150 && red < 80,
      `${cropFocus} focus centre red=${red} blue=${blue}`);
  }
  // Real color-grade renders: one muted colour still (0xB45A3C) graded
  // four ways — mono collapses the channels, warm widens the red-blue
  // gap, cool narrows/reverses it, vivid widens the channel spread.
  const gradeImg = join(dir, 'grade.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=0xB45A3C:size=800x800',
    '-frames:v', '1', gradeImg], { stdio: 'ignore' });
  const graded: Record<string, [number, number, number]> = {};
  for (const colorGrade of ['none', 'vivid', 'warm', 'cool', 'mono'] as const) {
    const gradeOut = join(dir, `grade-${colorGrade}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: gradeImg, motion: 'static' }],
      outputPath: gradeOut, durationSeconds: 1, ratio: '1:1', colorGrade,
    });
    graded[colorGrade] = [0, 1, 2].map((c) => {
      const raw = execFileSync(ffmpegBin(), [
        '-v', 'error', '-ss', '0.5', '-i', gradeOut, '-frames:v', '1',
        '-vf', 'crop=200:200:440:440,format=rgb24', '-f', 'rawvideo', '-',
      ], { maxBuffer: 1024 * 1024 });
      let sum = 0; let n = 0;
      for (let i = c; i < raw.length; i += 3) { sum += raw[i]; n++; }
      return sum / n;
    }) as [number, number, number];
  }
  const spread = (v: [number, number, number]) => Math.max(...v) - Math.min(...v);
  assert.ok(spread(graded.mono) < 12, `mono channels collapse ${graded.mono}`);
  assert.ok(spread(graded.vivid) > spread(graded.none) + 15,
    `vivid spread ${spread(graded.vivid)} vs none ${spread(graded.none)}`);
  assert.ok(graded.warm[0] - graded.warm[2] > graded.none[0] - graded.none[2] + 15,
    `warm red-blue gap ${graded.warm} vs none ${graded.none}`);
  assert.ok(graded.cool[0] - graded.cool[2] < graded.none[0] - graded.none[2] - 15,
    `cool red-blue gap ${graded.cool} vs none ${graded.none}`);
  // Real vignette renders on the same still: corners darken with
  // strength while the centre stays put.
  const vigMean = async (vignette: 'none' | 'light' | 'strong', crop: string) => {
    const out = join(dir, `vig-${vignette}-${crop.replace(/:/g, '_')}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: gradeImg, motion: 'static' }],
      outputPath: out, durationSeconds: 1, ratio: '1:1', vignette,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', `crop=${crop},format=gray`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let sum = 0; for (const b of raw) sum += b;
    return sum / raw.length;
  };
  const cornerNone = await vigMean('none', '80:80:0:0');
  const cornerLight = await vigMean('light', '80:80:0:0');
  const cornerStrong = await vigMean('strong', '80:80:0:0');
  const centreStrong = await vigMean('strong', '200:200:440:440');
  const centreNone = await vigMean('none', '200:200:440:440');
  assert.ok(cornerLight < cornerNone - 8,
    `light vignette darkens corner ${cornerLight} vs ${cornerNone}`);
  assert.ok(cornerStrong < cornerLight - 8,
    `strong vignette darkens corner more ${cornerStrong} vs ${cornerLight}`);
  assert.ok(Math.abs(centreStrong - centreNone) < 6,
    `vignette leaves centre alone ${centreStrong} vs ${centreNone}`);
  // Real grain renders on the same still: luma spread grows with
  // strength while the mean stays put.
  const grainStats = async (grain: 'none' | 'light' | 'strong') => {
    const out = join(dir, `grain-${grain}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: gradeImg, motion: 'static' }],
      outputPath: out, durationSeconds: 1, ratio: '1:1', grain,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=400:400:340:340,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let sum = 0; for (const b of raw) sum += b;
    const mean = sum / raw.length;
    let sq = 0; for (const b of raw) sq += (b - mean) ** 2;
    return { mean, stdev: Math.sqrt(sq / raw.length) };
  };
  const grainNone = await grainStats('none');
  const grainLight = await grainStats('light');
  const grainStrong = await grainStats('strong');
  assert.ok(grainLight.stdev > grainNone.stdev + 1.5,
    `light grain spreads luma ${grainLight.stdev} vs ${grainNone.stdev}`);
  assert.ok(grainStrong.stdev > grainLight.stdev + 1.5,
    `strong grain spreads luma more ${grainStrong.stdev} vs ${grainLight.stdev}`);
  assert.ok(Math.abs(grainStrong.mean - grainNone.mean) < 6,
    `grain leaves mean alone ${grainStrong.mean} vs ${grainNone.mean}`);
  // Real image-tone renders on the same still: brighter lifts the
  // centre mean, darker drops it, contrast widens the channel spread
  // (red up, blue down on this muted red still).
  const toneStats = async (imageTone: 'none' | 'brighter' | 'darker' | 'contrast') => {
    const out = join(dir, `tone-${imageTone}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: gradeImg, motion: 'static' }],
      outputPath: out, durationSeconds: 1, ratio: '1:1', imageTone,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=200:200:440:440,format=rgb24', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    const means = [0, 1, 2].map((c) => {
      let sum = 0; let n = 0;
      for (let i = c; i < raw.length; i += 3) { sum += raw[i]; n++; }
      return sum / n;
    });
    return { mean: (means[0] + means[1] + means[2]) / 3, spread: Math.max(...means) - Math.min(...means) };
  };
  const toneNone = await toneStats('none');
  const toneBrighter = await toneStats('brighter');
  const toneDarker = await toneStats('darker');
  const toneContrast = await toneStats('contrast');
  assert.ok(toneBrighter.mean > toneNone.mean + 8,
    `brighter lifts mean ${toneBrighter.mean} vs ${toneNone.mean}`);
  assert.ok(toneDarker.mean < toneNone.mean - 8,
    `darker drops mean ${toneDarker.mean} vs ${toneNone.mean}`);
  assert.ok(toneContrast.spread > toneNone.spread + 8,
    `contrast widens spread ${toneContrast.spread} vs ${toneNone.spread}`);
  // Real image-sharpness renders on a soft still (dark/light halves
  // blurred sigma 2): the steepest column-to-column step across the
  // edge grows with strength (measured 32 -> 39 -> 48 levels/px).
  const softImg = join(dir, 'soft.png');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'color=c=0x3c3c3c:size=400x800',
    '-f', 'lavfi', '-i', 'color=c=0xbebebe:size=400x800',
    '-filter_complex', '[0][1]hstack,gblur=sigma=2', '-frames:v', '1', softImg],
  { stdio: 'ignore' });
  const edgeGradient = async (imageSharpness: 'none' | 'light' | 'strong') => {
    const out = join(dir, `sharp-${imageSharpness}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: softImg, motion: 'static' }],
      outputPath: out, durationSeconds: 1, ratio: '1:1', imageSharpness,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=400:400:340:340,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    const cols: number[] = [];
    for (let x = 0; x < 400; x++) {
      let sum = 0;
      for (let y = 0; y < 400; y++) sum += raw[y * 400 + x];
      cols.push(sum / 400);
    }
    let steepest = 0;
    for (let x = 1; x < cols.length; x++) {
      steepest = Math.max(steepest, Math.abs(cols[x] - cols[x - 1]));
    }
    return steepest;
  };
  const sharpNone = await edgeGradient('none');
  const sharpLight = await edgeGradient('light');
  const sharpStrong = await edgeGradient('strong');
  assert.ok(sharpLight > sharpNone + 3,
    `light sharpness steepens edge ${sharpLight} vs ${sharpNone}`);
  assert.ok(sharpStrong > sharpLight + 3,
    `strong sharpness steepens edge more ${sharpStrong} vs ${sharpLight}`);
  // Real image-denoise renders on a noisy still (dark/light halves
  // + noise=alls=25): flat-area luma stdev falls with strength
  // (measured 16.0 -> 11.1 -> 5.7 on the source still).
  const noisyImg = join(dir, 'noisy.png');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'color=c=0x404040:size=400x800',
    '-f', 'lavfi', '-i', 'color=c=0xc0c0c0:size=400x800',
    '-filter_complex', '[0][1]hstack,noise=alls=25:allf=t',
    '-frames:v', '1', noisyImg],
  { stdio: 'ignore' });
  const flatStdev = async (imageDenoise: 'none' | 'light' | 'strong') => {
    const out = join(dir, `denoise-${imageDenoise}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: noisyImg, motion: 'static' }],
      outputPath: out, durationSeconds: 1, ratio: '1:1', imageDenoise,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=200:200:100:440,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
    return Math.sqrt(raw.reduce((a, b) => a + (b - mean) ** 2, 0) / raw.length);
  };
  const denoiseNone = await flatStdev('none');
  const denoiseLight = await flatStdev('light');
  const denoiseStrong = await flatStdev('strong');
  assert.ok(denoiseLight < denoiseNone - 1,
    `light denoise calms noise ${denoiseLight} vs ${denoiseNone}`);
  assert.ok(denoiseStrong < denoiseLight - 1,
    `strong denoise calms noise more ${denoiseStrong} vs ${denoiseLight}`);
  // Real progress-bar render on a blue still: orange pixels in the
  // bottom row grow with clip time (quarter, half, near-full), and a
  // top bar leaves the bottom row clean.
  const barImg = join(dir, 'bar.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=blue:size=800x800',
    '-frames:v', '1', barImg], { stdio: 'ignore' });
  const orangeInRow = (file: string, at: string, y: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', file, '-frames:v', '1',
      '-vf', `crop=720:1:0:${y},format=rgb24`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let n = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] > 200 && raw[i + 1] > 80 && raw[i + 1] < 160 && raw[i + 2] < 80) n++;
    }
    return n;
  };
  const barOut = join(dir, 'bar-bottom.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: barImg, motion: 'static' }],
    outputPath: barOut, durationSeconds: 4, ratio: '9:16', progressBar: 'bottom',
  });
  const barEarly = orangeInRow(barOut, '1', 1275);
  const barMid = orangeInRow(barOut, '2', 1275);
  const barLate = orangeInRow(barOut, '3.8', 1275);
  assert.ok(barEarly > 120 && barEarly < 240, `bar quarter at 1s/4s ${barEarly}`);
  assert.ok(barMid > 300 && barMid < 420, `bar half at 2s/4s ${barMid}`);
  assert.ok(barLate > 620, `bar near-full at 3.8s/4s ${barLate}`);
  const barTopOut = join(dir, 'bar-top.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: barImg, motion: 'static' }],
    outputPath: barTopOut, durationSeconds: 4, ratio: '9:16', progressBar: 'top',
  });
  assert.ok(orangeInRow(barTopOut, '2', 4) > 300, 'top bar grows at the top');
  assert.equal(orangeInRow(barTopOut, '2', 1275), 0, 'top bar leaves bottom clean');
  // Real navy-bar render: same growth, zero orange pixels, and the
  // bottom row really is dark navy (low red, blue above red).
  const barNavyOut = join(dir, 'bar-navy.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: barImg, motion: 'static' }],
    outputPath: barNavyOut, durationSeconds: 4, ratio: '9:16',
    progressBar: 'bottom', progressBarColor: 'navy',
  });
  assert.equal(orangeInRow(barNavyOut, '2', 1275), 0, 'navy bar is not orange');
  const navyRaw = execFileSync(ffmpegBin(), [
    '-v', 'error', '-ss', '2', '-i', barNavyOut, '-frames:v', '1',
    '-vf', 'crop=100:1:0:1275,format=rgb24', '-f', 'rawvideo', '-',
  ], { maxBuffer: 1024 * 1024 });
  let nr = 0; let nb = 0;
  for (let i = 0; i + 2 < navyRaw.length; i += 3) { nr += navyRaw[i]; nb += navyRaw[i + 2]; }
  const navyPx = navyRaw.length / 3;
  assert.ok(nr / navyPx < 40 && nb / navyPx > nr / navyPx + 10,
    `navy bar pixels r=${(nr / navyPx).toFixed(1)} b=${(nb / navyPx).toFixed(1)}`);
  const borderOut = join(dir, 'border-orange.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: barImg, motion: 'static' }],
    outputPath: borderOut, durationSeconds: 2, ratio: '9:16', frameBorder: 'orange',
  });
  assert.ok(orangeInRow(borderOut, '1', 5) > 700, 'border top edge orange');
  assert.ok(orangeInRow(borderOut, '1', 1275) > 700, 'border bottom edge orange');
  assert.equal(orangeInRow(borderOut, '1', 640), 22,
    'border sides only at mid-height (2x11px)');
  const borderNavyOut = join(dir, 'border-navy.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: barImg, motion: 'static' }],
    outputPath: borderNavyOut, durationSeconds: 2, ratio: '9:16', frameBorder: 'navy',
  });
  assert.equal(orangeInRow(borderNavyOut, '1', 5), 0, 'navy border is not orange');
  // Real flip render: left-red/right-blue still; flipped, the left
  // half of the frame is blue and the right half red (and the plain
  // render keeps red left), proving the mirror really lands.
  const flipImg = join(dir, 'flip.png');
  execFileSync(ffmpegBin(), ['-y',
    '-f', 'lavfi', '-i', 'color=c=red:size=400x800',
    '-f', 'lavfi', '-i', 'color=c=blue:size=400x800',
    '-filter_complex', '[0][1]hstack', '-frames:v', '1', flipImg],
  { stdio: 'ignore' });
  const halfColour = (file: string, x: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1',
      '-vf', `crop=100:100:${x}:590,format=rgb24`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let r = 0; let b = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) { r += raw[i]; b += raw[i + 2]; }
    return { r: r / (raw.length / 3), b: b / (raw.length / 3) };
  };
  const plainOut = join(dir, 'flip-plain.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: flipImg, motion: 'static' }],
    outputPath: plainOut, durationSeconds: 1, ratio: '9:16',
  });
  assert.ok(halfColour(plainOut, 50).r > 150, 'plain render red on the left');
  const flipOut = join(dir, 'flip-on.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: flipImg, motion: 'static' }],
    outputPath: flipOut, durationSeconds: 1, ratio: '9:16',
    flipHorizontal: true,
  });
  assert.ok(halfColour(flipOut, 50).b > 150, 'flipped render blue on the left');
  assert.ok(halfColour(flipOut, 570).r > 150, 'flipped render red on the right');
  // Real rotation renders on the same left-red/right-blue still:
  // 90 CW sends the red left half to the top, 270 CW to the bottom,
  // 180 swaps the halves — proving the quarter-turns really land.
  const colourAt = (file: string, x: number, y: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1',
      '-vf', `crop=100:100:${x}:${y},format=rgb24`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let r = 0; let b = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) { r += raw[i]; b += raw[i + 2]; }
    return { r: r / (raw.length / 3), b: b / (raw.length / 3) };
  };
  const rot90Out = join(dir, 'rotate-90.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: flipImg, motion: 'static' }],
    outputPath: rot90Out, durationSeconds: 1, ratio: '9:16', imageRotation: 90,
  });
  assert.ok(colourAt(rot90Out, 310, 100).r > 150, '90 CW red on top');
  assert.ok(colourAt(rot90Out, 310, 1080).b > 150, '90 CW blue at bottom');
  const rot270Out = join(dir, 'rotate-270.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: flipImg, motion: 'static' }],
    outputPath: rot270Out, durationSeconds: 1, ratio: '9:16', imageRotation: 270,
  });
  assert.ok(colourAt(rot270Out, 310, 100).b > 150, '270 CW blue on top');
  assert.ok(colourAt(rot270Out, 310, 1080).r > 150, '270 CW red at bottom');
  const rot180Out = join(dir, 'rotate-180.mp4');
  await renderMotionSequence({
    scenes: [{ inputPath: flipImg, motion: 'static' }],
    outputPath: rot180Out, durationSeconds: 1, ratio: '9:16', imageRotation: 180,
  });
  assert.ok(colourAt(rot180Out, 50, 590).b > 150, '180 blue on the left');
  assert.ok(colourAt(rot180Out, 570, 590).r > 150, '180 red on the right');
  // Real scene-counter render: two blue stills, no captions — the black
  // badge with white digits must sit top-left in both scenes, and the
  // bottom-left stays clean blue.
  const counterOut = join(dir, 'counter.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
    ],
    outputPath: counterOut, durationSeconds: 2, ratio: '9:16', sceneCounter: true,
  });
  const badgePixels = (at: string, y: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', counterOut, '-frames:v', '1',
      '-vf', `crop=220:110:0:${y},format=rgb24`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let black = 0; let white = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] < 40 && raw[i + 1] < 40 && raw[i + 2] < 40) black++;
      if (raw[i] > 200 && raw[i + 1] > 200 && raw[i + 2] > 200) white++;
    }
    return { black, white };
  };
  for (const at of ['0.5', '3']) {
    const badge = badgePixels(at, 0);
    assert.ok(badge.black > 800, `counter badge box at ${at}s ${badge.black}`);
    assert.ok(badge.white > 30, `counter digits at ${at}s ${badge.white}`);
  }
  assert.equal(badgePixels('0.5', 1170).black, 0, 'counter leaves bottom-left clean');
  // Real brand-text render: no captions — semi-opaque white handle must
  // sit top-center in the first and last scene, bottom-center clean.
  const brandOut = join(dir, 'brand.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
    ],
    outputPath: brandOut, durationSeconds: 2, ratio: '9:16',
    brandText: '@premiumai.store',
  });
  const brandPixels = (at: string, y: number) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', brandOut, '-frames:v', '1',
      '-vf', `crop=440:110:140:${y},format=rgb24`, '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let bright = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] > 150 && raw[i + 1] > 150 && raw[i + 2] > 150) bright++;
    }
    return bright;
  };
  for (const at of ['0.5', '3']) {
    assert.ok(brandPixels(at, 0) > 100, `brand text top-center at ${at}s ${brandPixels(at, 0)}`);
  }
  assert.equal(brandPixels('0.5', 1170), 0, 'brand text leaves bottom-center clean');
  // Real hook render: no captions — boxed title center-screen in the
  // first scene, gone in the second.
  const hookOut = join(dir, 'hook.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
    ],
    outputPath: hookOut, durationSeconds: 2, ratio: '9:16',
    hookText: 'مش حساب هيتقفل',
  });
  const hookPixels = (at: string) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', hookOut, '-frames:v', '1',
      '-vf', 'crop=560:300:80:490,format=rgb24', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let black = 0; let white = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] < 40 && raw[i + 1] < 40 && raw[i + 2] < 40) black++;
      if (raw[i] > 200 && raw[i + 1] > 200 && raw[i + 2] > 200) white++;
    }
    return { black, white };
  };
  const hookFirst = hookPixels('0.5');
  assert.ok(hookFirst.black > 3000, `hook box center first scene ${hookFirst.black}`);
  assert.ok(hookFirst.white > 200, `hook glyphs center first scene ${hookFirst.white}`);
  const hookSecond = hookPixels('3');
  assert.equal(hookSecond.black, 0, 'hook gone in second scene');
  assert.equal(hookSecond.white, 0, 'hook glyphs gone in second scene');
  // Real CTA render: no captions — orange box above caption zone in the
  // last scene only, absent in the first.
  const ctaOut = join(dir, 'cta.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
      { inputPath: barImg, motion: 'static', durationSeconds: 2 },
    ],
    outputPath: ctaOut, durationSeconds: 2, ratio: '9:16',
    ctaText: 'تابعنا وابعتلنا واتساب',
  });
  const ctaPixels = (at: string) => {
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', at, '-i', ctaOut, '-frames:v', '1',
      '-vf', 'crop=560:220:80:850,format=rgb24', '-f', 'rawvideo', '-',
    ], { maxBuffer: 1024 * 1024 });
    let orange = 0; let white = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] > 200 && raw[i + 1] > 70 && raw[i + 1] < 170 && raw[i + 2] < 80) orange++;
      if (raw[i] > 200 && raw[i + 1] > 200 && raw[i + 2] > 200) white++;
    }
    return { orange, white };
  };
  const ctaFirst = ctaPixels('0.5');
  assert.equal(ctaFirst.orange, 0, 'CTA absent in first scene');
  const ctaLast = ctaPixels('3');
  assert.ok(ctaLast.orange > 3000, `CTA orange box last scene ${ctaLast.orange}`);
  assert.ok(ctaLast.white > 200, `CTA glyphs last scene ${ctaLast.white}`);
  // Real caption-outline renders: white caption on a white still, so
  // the only dark pixels in the caption band are the black outline —
  // strong must lay down far more of them than light.
  const whiteImg = join(dir, 'white.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=white:size=800x800',
    '-frames:v', '1', whiteImg], { stdio: 'ignore' });
  const blackImg = join(dir, 'black.png');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'color=c=black:size=800x800',
    '-frames:v', '1', blackImg], { stdio: 'ignore' });
  const outlineDarkPixels = async (captionOutline: 'light' | 'strong') => {
    const out = join(dir, `outline-${captionOutline}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: whiteImg, motion: 'static', caption: 'حدّ الترجمة القوي بيبان' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionOutline,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=720:320:0:960,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 4 * 1024 * 1024 });
    let dark = 0;
    for (const px of raw) if (px < 60) dark++;
    return dark;
  };
  const outlineLight = await outlineDarkPixels('light');
  const outlineStrong = await outlineDarkPixels('strong');
  assert.ok(outlineLight > 200, `light outline dark pixels ${outlineLight}`);
  assert.ok(outlineStrong > outlineLight * 1.4,
    `strong outline dark pixels ${outlineStrong} vs light ${outlineLight}`);
  // Real caption-shadow renders: white caption on a white still. The
  // shadow is semi-transparent black (BackColour &H80000000), so it
  // lands as mid-gray (60-200), distinct from the black outline
  // (<60) both renders share — strong must lay down far more gray.
  const shadowGrayPixels = async (captionShadow: 'none' | 'strong') => {
    const out = join(dir, `shadow-${captionShadow}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: whiteImg, motion: 'static', caption: 'ظل الترجمة القوي بيبان' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionShadow,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=720:320:0:960,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 4 * 1024 * 1024 });
    let gray = 0;
    for (const px of raw) if (px >= 60 && px < 200) gray++;
    return gray;
  };
  const shadowNone = await shadowGrayPixels('none');
  const shadowStrong = await shadowGrayPixels('strong');
  assert.ok(shadowStrong > 1000, `strong shadow gray pixels ${shadowStrong}`);
  assert.ok(shadowStrong > shadowNone * 1.8,
    `strong shadow gray pixels ${shadowStrong} vs none ${shadowNone}`);
  // Real caption-box-opacity renders: boxed white caption on a white
  // still, so the caption band's mean luma is set by the black box —
  // solid darkest, semi mid-gray box, faint lightest, in that order.
  const boxBandMean = async (captionBoxOpacity: 'solid' | 'semi' | 'faint') => {
    const out = join(dir, `box-${captionBoxOpacity}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: whiteImg, motion: 'static', caption: 'خلفية الترجمة الشفافة' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionBoxed: true, captionBoxOpacity,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=720:320:0:960,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 4 * 1024 * 1024 });
    let sum = 0;
    for (const px of raw) sum += px;
    return sum / raw.length;
  };
  const boxSolid = await boxBandMean('solid');
  const boxSemi = await boxBandMean('semi');
  const boxFaint = await boxBandMean('faint');
  assert.ok(boxSemi > boxSolid + 5,
    `semi box band mean ${boxSemi} vs solid ${boxSolid}`);
  assert.ok(boxFaint > boxSemi + 5,
    `faint box band mean ${boxFaint} vs semi ${boxSemi}`);
  // Real caption-lift renders: white caption on a black still, dark
  // pixels in the bottom 200px — normal caption sits there, high
  // lift moves it well above, so the bottom band empties.
  const liftBottomDark = async (captionLift: 'normal' | 'high') => {
    const out = join(dir, `lift-${captionLift}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: blackImg, motion: 'static', caption: 'ترجمة مرفوعة عن الحافة' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionLift,
    });
    const raw = execFileSync(ffmpegBin(), [
      '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
      '-vf', 'crop=720:200:0:1080,format=gray', '-f', 'rawvideo', '-',
    ], { maxBuffer: 4 * 1024 * 1024 });
    let bright = 0;
    for (const px of raw) if (px > 200) bright++;
    return bright;
  };
  const liftNormal = await liftBottomDark('normal');
  const liftHigh = await liftBottomDark('high');
  assert.ok(liftNormal > 1000, `normal lift bottom bright pixels ${liftNormal}`);
  assert.ok(liftHigh < liftNormal * 0.2,
    `high lift bottom bright pixels ${liftHigh} vs normal ${liftNormal}`);
  // Real caption-width renders: a long white caption on black —
  // wide text reaches the side bands, narrow wraps inside them.
  const widthSideBright = async (captionWidth: 'narrow' | 'wide') => {
    const out = join(dir, `width-${captionWidth}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: blackImg, motion: 'static', caption: 'دي ترجمة طويلة عشان تلف على كذا سطر وتوصل لحواف الشاشة من الناحيتين بوضوح' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionWidth,
    });
    let bright = 0;
    for (const x of [0, 630]) {
      const raw = execFileSync(ffmpegBin(), [
        '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
        '-vf', `crop=90:500:${x}:780,format=gray`, '-f', 'rawvideo', '-',
      ], { maxBuffer: 4 * 1024 * 1024 });
      for (const px of raw) if (px > 200) bright++;
    }
    return bright;
  };
  const widthNarrow = await widthSideBright('narrow');
  const widthWide = await widthSideBright('wide');
  assert.ok(widthWide > 500, `wide caption side bright pixels ${widthWide}`);
  assert.ok(widthNarrow < widthWide * 0.2,
    `narrow caption side bright pixels ${widthNarrow} vs wide ${widthWide}`);
  // Real caption-alignment renders: a short white caption on black —
  // left alignment lights the left band only, right the right band.
  const alignBandBright = async (captionAlign: 'left' | 'right') => {
    const out = join(dir, `align-${captionAlign}.mp4`);
    await renderMotionSequence({
      scenes: [{ inputPath: blackImg, motion: 'static', caption: 'سطر قصير' }],
      outputPath: out, durationSeconds: 1, ratio: '9:16',
      captionSize: 'large', captionAlign,
    });
    const bands: number[] = [];
    for (const x of [0, 540]) {
      const raw = execFileSync(ffmpegBin(), [
        '-v', 'error', '-ss', '0.5', '-i', out, '-frames:v', '1',
        '-vf', `crop=180:500:${x}:780,format=gray`, '-f', 'rawvideo', '-',
      ], { maxBuffer: 4 * 1024 * 1024 });
      let bright = 0;
      for (const px of raw) if (px > 200) bright++;
      bands.push(bright);
    }
    return bands;
  };
  const [alignLeftL, alignLeftR] = await alignBandBright('left');
  const [alignRightL, alignRightR] = await alignBandBright('right');
  assert.ok(alignLeftL > 500, `left caption left-band bright pixels ${alignLeftL}`);
  assert.ok(alignLeftR < alignLeftL * 0.2,
    `left caption right-band bright pixels ${alignLeftR} vs left ${alignLeftL}`);
  assert.ok(alignRightR > 500, `right caption right-band bright pixels ${alignRightR}`);
  assert.ok(alignRightL < alignRightR * 0.2,
    `right caption left-band bright pixels ${alignRightL} vs right ${alignRightR}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('motion-video.verify: ok (validation, filters, ASS captions, real single + 3-scene crossfade + varied-duration + looped background-music-under-voice render with padded aac audio + burned Arabic captions)');
