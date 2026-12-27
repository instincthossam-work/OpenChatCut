import assert from 'node:assert/strict';
import { captionPreviewStyle, logoPreviewStyle, pickCaptionPreviewText, resolveCaptionPreviewSceneIndex, stepCaptionPreviewSceneIndex } from './caption-preview';

// Numbers pinned to buildMotionAss in server/plugins/motion-video.ts:
// size factors 0.05/0.07/0.09 of width, marginH 6% width, marginV 9%
// height, navy flips outline/box to white, boxed uses the outline colour.
const base = captionPreviewStyle({
  ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
  captionBoxed: false, captionColor: 'white', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
});
assert.equal(base.aspectRatio, '720 / 1280');
assert.equal(base.fontSizeCqw, 7, 'medium = 7% of frame width');
assert.equal(base.color, '#FFFFFF');
assert.equal(base.outlineColor, '#000000');
assert.equal(base.boxColor, null, 'unboxed keeps outline-only look');
assert.equal(base.outlineEm, 0.05, 'normal outline = original preview shadow');
assert.equal(base.shadowEm, 0, 'no shadow = original preview');
for (const [captionShadow, shadowEm] of [
  ['none', 0], ['light', 0.04], ['strong', 0.0833],
] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
    captionShadow, captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
  }).shadowEm, shadowEm, `${captionShadow} shadow preview offset`);
}
for (const [captionOutline, outlineEm] of [
  ['light', 0.025], ['normal', 0.05], ['strong', 0.0875],
] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: false, captionColor: 'white', captionOutline, captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
  }).outlineEm, outlineEm, `${captionOutline} outline preview width`);
}
assert.equal(base.alignItems, 'flex-end');
assert.equal(base.marginHCqw, 6);
assert.equal(base.marginVCqw, 16, '9% of 1280 height = 16% of 720 width');

assert.equal(captionPreviewStyle({
  ratio: '16:9', captionSize: 'small', captionPosition: 'top',
  captionBoxed: true, captionColor: 'orange', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
}).fontSizeCqw, 5);
const large = captionPreviewStyle({
  ratio: '16:9', captionSize: 'large', captionPosition: 'top',
  captionBoxed: true, captionColor: 'orange', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
});
assert.equal(large.fontSizeCqw, 9);
assert.equal(large.alignItems, 'flex-start');
assert.equal(large.color, '#FF7A1A');
assert.equal(large.boxColor, '#000000', 'boxed background is the outline colour');
assert.equal(large.marginVCqw, 5.0625, '9% of 720 height in 1280-width units');

const navy = captionPreviewStyle({
  ratio: '1:1', captionSize: 'medium', captionPosition: 'middle',
  captionBoxed: true, captionColor: 'navy', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
});
assert.equal(navy.color, '#0B1F3A');
assert.equal(navy.outlineColor, '#FFFFFF', 'navy flips outline to white');
assert.equal(navy.boxColor, '#FFFFFF');
assert.equal(navy.alignItems, 'center');
assert.equal(navy.marginVCqw, 0, 'centred captions have no vertical margin');

assert.equal(captionPreviewStyle({
  ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
  captionBoxed: false, captionColor: 'yellow', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
}).color, '#FFE600');

// 4:5 feed portrait preview mirrors the 720x900 render frame.
const feed = captionPreviewStyle({
  ratio: '4:5', captionSize: 'medium', captionPosition: 'bottom',
  captionBoxed: false, captionColor: 'white', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
});
assert.equal(feed.aspectRatio, '720 / 900');
assert.equal(feed.marginVCqw, 11.25, '9% of 900 height = 11.25% of 720 width');

// Box opacity mirrors the server ASS alpha: solid opaque hex (the
// original preview), semi/faint rgba at 0.5/0.25, navy white box too,
// and unboxed stays null whatever the opacity.
for (const [captionBoxOpacity, boxColor] of [
  ['solid', '#000000'], ['semi', 'rgba(0, 0, 0, 0.5)'], ['faint', 'rgba(0, 0, 0, 0.25)'],
] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: true, captionColor: 'white', captionOutline: 'normal',
    captionShadow: 'none', captionBoxOpacity, captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
  }).boxColor, boxColor, `${captionBoxOpacity} box preview colour`);
}
assert.equal(captionPreviewStyle({
  ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
  captionBoxed: true, captionColor: 'navy', captionOutline: 'normal',
  captionShadow: 'none', captionBoxOpacity: 'semi', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
}).boxColor, 'rgba(255, 255, 255, 0.5)', 'navy semi box is translucent white');
assert.equal(captionPreviewStyle({
  ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
  captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
  captionShadow: 'none', captionBoxOpacity: 'faint', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center',
}).boxColor, null, 'unboxed ignores box opacity');

// Caption lift mirrors the server margin factors: raised 1.8x and
// high 2.8x the 16cqw bottom margin; middle ignores it.
for (const [captionLift, marginVCqw] of [
  ['normal', 16], ['raised', 28.8], ['high', 44.8],
] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
    captionShadow: 'none', captionBoxOpacity: 'solid', captionLift, captionWidth: 'normal', captionAlign: 'center',
  }).marginVCqw, marginVCqw, `${captionLift} lift preview margin`);
}
assert.equal(captionPreviewStyle({
  ratio: '9:16', captionSize: 'medium', captionPosition: 'middle',
  captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
  captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'high', captionWidth: 'normal', captionAlign: 'center',
}).marginVCqw, 0, 'centred captions ignore lift');

// Caption width mirrors the server side margins (6/14/3% of width).
for (const [captionWidth, marginHCqw] of [
  ['normal', 6], ['narrow', 14], ['wide', 3],
] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
    captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal',
    captionWidth, captionAlign: 'center',
  }).marginHCqw, marginHCqw, `${captionWidth} width preview margin`);
}

// Caption alignment mirrors the ASS alignment code (physical sides).
for (const captionAlign of ['center', 'right', 'left'] as const) {
  assert.equal(captionPreviewStyle({
    ratio: '9:16', captionSize: 'medium', captionPosition: 'bottom',
    captionBoxed: false, captionColor: 'white', captionOutline: 'normal',
    captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal',
    captionWidth: 'normal', captionAlign,
  }).textAlign, captionAlign, `${captionAlign} alignment preview`);
}

assert.equal(pickCaptionPreviewText(['', '  ', 'أول ترجمة', 'تانية'], 'مثال'), 'أول ترجمة');
assert.equal(pickCaptionPreviewText([], 'مثال'), 'مثال');
assert.equal(pickCaptionPreviewText([undefined, ''], 'مثال'), 'مثال');

assert.equal(resolveCaptionPreviewSceneIndex(0, 3), 0);
assert.equal(resolveCaptionPreviewSceneIndex(2, 3), 2);
assert.equal(resolveCaptionPreviewSceneIndex(9, 3), 2, 'deleted scenes clamp to the last one');
assert.equal(resolveCaptionPreviewSceneIndex(-1, 3), 0);
assert.equal(resolveCaptionPreviewSceneIndex(1.9, 3), 1);
assert.equal(resolveCaptionPreviewSceneIndex(2, 0), 0, 'no scenes previews the neutral frame');
assert.equal(resolveCaptionPreviewSceneIndex(Number.NaN, 3), 0);

assert.equal(stepCaptionPreviewSceneIndex(0, 3, 1), 1);
assert.equal(stepCaptionPreviewSceneIndex(2, 3, 1), 2, 'next clamps at the last scene, no wrap');
assert.equal(stepCaptionPreviewSceneIndex(0, 3, -1), 0, 'previous clamps at the first scene');
assert.equal(stepCaptionPreviewSceneIndex(1, 3, -1), 0);
assert.equal(stepCaptionPreviewSceneIndex(9, 3, -1), 1, 'stale index resolves before stepping');
assert.equal(stepCaptionPreviewSceneIndex(1, 0, 1), 0, 'no scenes stays on the neutral frame');
assert.equal(stepCaptionPreviewSceneIndex(1, 3, Number.NaN), 0);

// Logo preview mirrors MOTION_LOGO_SIZES/MARGIN on the server.
assert.deepEqual(logoPreviewStyle({ logoPosition: 'top-right', logoSize: 'medium' }),
  { widthCqw: 18, insetCqw: 4, top: true, right: true });
assert.deepEqual(logoPreviewStyle({ logoPosition: 'bottom-left', logoSize: 'large' }),
  { widthCqw: 25, insetCqw: 4, top: false, right: false });
assert.equal(logoPreviewStyle({ logoPosition: 'top-left', logoSize: 'small' }).widthCqw, 12);

console.log('caption-preview.verify: ok');
