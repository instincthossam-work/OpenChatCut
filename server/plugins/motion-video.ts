// POST /generate/motion-video — free local "motion video" route: turn one
// or more still images from the media pool into a camera-move clip
// (Ken Burns zoom / pan per scene, crossfades between scenes, optional
// voice/music track muxed in, optional per-scene caption burned in via
// libass) rendered on this machine with ffmpeg. No
// provider, no API key, no spend — this is the subscription/free video
// path: generate the stills with a subscription image model (e.g.
// Antigravity/Google AI Pro), voice with Edge TTS, then assemble locally.
// Output lands in the uploads dir like every generated asset.
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdir, mkdtemp, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { isSafeUploadName, resolveUploadFile, uploadDir } from '../media-dir.ts';
import { ffmpegBin } from '../media-binaries.ts';
import { ffmpegThreadArgs, spawnMediaProcess } from '../media-process.ts';

export const MOTION_KINDS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'static'] as const;
export type MotionKind = (typeof MOTION_KINDS)[number];

export const MOTION_RATIOS = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
  // Feed portrait (Facebook/Instagram): high quality lands on 1080x1350.
  '4:5': { width: 720, height: 900 },
} as const;
export type MotionRatio = keyof typeof MOTION_RATIOS;
/** Output resolution: standard (720p-class, the original) or high (1080p-class). */
export const MOTION_QUALITIES = { standard: 1, high: 1.5 } as const;
export type MotionQuality = keyof typeof MOTION_QUALITIES;

/** Frame size for a ratio at a quality (high = 1080x1920 for 9:16 shorts). */
export function motionDimensions(
  ratio: MotionRatio, quality: MotionQuality = 'standard',
): { width: number; height: number } {
  const base = MOTION_RATIOS[ratio];
  const scale = MOTION_QUALITIES[quality];
  return { width: Math.round(base.width * scale), height: Math.round(base.height * scale) };
}

export const MOTION_MIN_SECONDS = 1;
export const MOTION_MAX_SECONDS = 30;
export const MOTION_MAX_SCENES = 12;
export const MOTION_MAX_TOTAL_SECONDS = 120;
export const MOTION_CROSSFADE_SECONDS = 0.5;
export const MOTION_FPS = 30;
/** Output frame rate: 24 cinematic / 30 default (original) / 60 smooth. */
export const MOTION_FRAME_RATES = [24, 30, 60] as const;
export type MotionFrameRate = (typeof MOTION_FRAME_RATES)[number];
export const MOTION_MAX_CAPTION_CHARS = 280;
/** Brand text burned top-center for the whole clip (e.g. @handle). */
export const MOTION_MAX_BRAND_TEXT_CHARS = 60;
export const MOTION_MAX_HOOK_TEXT_CHARS = 80;
export const MOTION_MAX_CTA_TEXT_CHARS = 80;
export const MOTION_DEFAULT_MUSIC_VOLUME = 0.15;
/** Voice gain: 1 = as recorded (original); up to 1.5 boosts quiet TTS. */
export const MOTION_DEFAULT_VOICE_VOLUME = 1;
export const MOTION_MAX_VOICE_VOLUME = 1.5;
export const MOTION_CAPTION_SIZES = ['small', 'medium', 'large'] as const;
export type MotionCaptionSize = (typeof MOTION_CAPTION_SIZES)[number];
export const MOTION_CAPTION_POSITIONS = ['bottom', 'middle', 'top'] as const;
export type MotionCaptionPosition = (typeof MOTION_CAPTION_POSITIONS)[number];
export const MOTION_CAPTION_COLORS = ['white', 'yellow', 'orange', 'navy'] as const;
export type MotionCaptionColor = (typeof MOTION_CAPTION_COLORS)[number];
/** Burned-caption outline strength (normal = the original outline, so
 * the default ASS style is byte-identical). The factor scales the
 * font-derived outline width (plain fontSize/12, boxed fontSize/8 —
 * boxed uses the outline width as box padding), so it tracks caption
 * size and output resolution like the original. At 720 wide, medium
 * captions: plain 2/4/7px, boxed 3/6/11px. Captions only — counter,
 * brand, hook and CTA styles keep their own outline widths. */
export const MOTION_CAPTION_OUTLINES = ['light', 'normal', 'strong'] as const;
export type MotionCaptionOutline = (typeof MOTION_CAPTION_OUTLINES)[number];
export const MOTION_CAPTION_OUTLINE_FACTORS: Record<MotionCaptionOutline, number> = {
  light: 0.5, normal: 1, strong: 1.75,
};
/** Burned-caption drop shadow (none = the original ASS Shadow 0, so
 * the default style is byte-identical). Depth scales with font size
 * like the outline: light max(1, fontSize/25), strong
 * max(2, fontSize/12) — at 720 wide: small 0/1/3px, medium 0/2/4px,
 * large 0/3/5px. libass draws it offset down-right in BackColour,
 * already semi-transparent black (&H80000000) in the Caption style.
 * Captions only — counter, brand, hook and CTA keep Shadow 0. */
export const MOTION_CAPTION_SHADOWS = ['none', 'light', 'strong'] as const;
export type MotionCaptionShadow = (typeof MOTION_CAPTION_SHADOWS)[number];
/** Boxed-caption background opacity (solid = the original opaque box,
 * so the default ASS style is byte-identical). Only applies when
 * captionBoxed: the BorderStyle 3 box takes OutlineColour, so its ASS
 * alpha byte carries the opacity — semi &H80 (50% see-through, the
 * usual shorts look), faint &HC0 (25% opaque). Plain captions keep
 * the opaque outline whatever this says. Note wrapped lines' boxes
 * overlap: solid hides that, semi/faint show a darker overlap band —
 * the known trade-off of a translucent ASS box. Captions only —
 * counter, hook and CTA boxes stay opaque. */
export const MOTION_CAPTION_BOX_OPACITIES = ['solid', 'semi', 'faint'] as const;
export type MotionCaptionBoxOpacity = (typeof MOTION_CAPTION_BOX_OPACITIES)[number];
export const MOTION_CAPTION_BOX_ALPHA: Record<MotionCaptionBoxOpacity, string> = {
  solid: '00', semi: '80', faint: 'C0',
};
/** Caption distance from the top/bottom edge (normal = the original
 * 9% of height, so the default ASS style is byte-identical). Raised/
 * high lift bottom captions clear of TikTok/Reels UI (description,
 * buttons) and drop top captions clear of the header; middle captions
 * ignore it (MarginV 0). Factor of the original margin: raised
 * 16.2% of height, high 25.2%. Captions only — counter, brand, hook
 * and CTA keep their own margins. */
export const MOTION_CAPTION_LIFTS = ['normal', 'raised', 'high'] as const;
export type MotionCaptionLift = (typeof MOTION_CAPTION_LIFTS)[number];
export const MOTION_CAPTION_LIFT_FACTORS: Record<MotionCaptionLift, number> = {
  normal: 1, raised: 1.8, high: 2.8,
};
/** Caption text width via side margins (normal = the original 6% of
 * width each side, so the default ASS style is byte-identical).
 * Narrow (14% each side) wraps earlier and keeps text clear of the
 * TikTok/Reels side buttons; wide (3%) fits more words per line for
 * landscape/feed ratios. Captions only — counter, brand, hook and
 * CTA keep their own margins. */
export const MOTION_CAPTION_WIDTHS = ['normal', 'narrow', 'wide'] as const;
export type MotionCaptionWidth = (typeof MOTION_CAPTION_WIDTHS)[number];
export const MOTION_CAPTION_WIDTH_MARGINS: Record<MotionCaptionWidth, number> = {
  normal: 0.06, narrow: 0.14, wide: 0.03,
};
/** Caption horizontal alignment (center = the original, so the
 * default ASS style is byte-identical). Right is the natural Arabic
 * reading start; left keeps short lines clear of the TikTok/Reels
 * side buttons on the right. Physical sides, not logical: the ASS
 * alignment code combines this with captionPosition (bottom
 * 1/2/3, middle 4/5/6, top 7/8/9 for left/center/right).
 * Captions only — counter, brand, hook and CTA keep their alignment. */
export const MOTION_CAPTION_ALIGNS = ['center', 'right', 'left'] as const;
export type MotionCaptionAlign = (typeof MOTION_CAPTION_ALIGNS)[number];
/** Scene-join look; every kind keeps the same crossfade overlap/timing. */
export const MOTION_TRANSITIONS = ['fade', 'fadeblack', 'fadewhite', 'slideleft'] as const;
export type MotionTransition = (typeof MOTION_TRANSITIONS)[number];
/** Overlap seconds per transition speed; all stay under the 1s scene minimum. */
export const MOTION_TRANSITION_SPEEDS = {
  fast: 0.2, normal: MOTION_CROSSFADE_SECONDS, slow: 0.8,
} as const;
export type MotionTransitionSpeed = keyof typeof MOTION_TRANSITION_SPEEDS;
/** Brand logo/watermark corner + width as a fraction of frame width. */
export const MOTION_LOGO_POSITIONS = ['top-right', 'top-left', 'bottom-right', 'bottom-left'] as const;
export type MotionLogoPosition = (typeof MOTION_LOGO_POSITIONS)[number];
export const MOTION_LOGO_SIZES = { small: 0.12, medium: 0.18, large: 0.25 } as const;
export type MotionLogoSize = keyof typeof MOTION_LOGO_SIZES;
/** Logo inset from the frame edges, fraction of frame width. */
export const MOTION_LOGO_MARGIN = 0.04;
/** Whole-clip fade in/out look (default none, the original hard start/end). */
export const MOTION_CLIP_FADES = ['none', 'black', 'white'] as const;
export type MotionClipFade = (typeof MOTION_CLIP_FADES)[number];
export const MOTION_CLIP_FADE_SECONDS = 0.5;
/** How a still whose aspect differs from the frame is fitted into it:
 * crop = cover-crop (original), blur = whole image over a blurred copy
 * of itself, bars = whole image over black. */
export const MOTION_IMAGE_FITS = ['crop', 'blur', 'bars'] as const;
export type MotionImageFit = (typeof MOTION_IMAGE_FITS)[number];
/** Which part of the still survives the cover crop (crop fit only):
 * center = original, top keeps heads in portrait, etc. */
export const MOTION_CROP_FOCUSES = ['center', 'top', 'bottom', 'left', 'right'] as const;
export type MotionCropFocus = (typeof MOTION_CROP_FOCUSES)[number];
/** Colour-grade preset for the stills (none = original colours).
 * Applied per scene before captions/logo, so text and branding stay
 * true-colour while the footage gets the look. */
export const MOTION_COLOR_GRADES = ['none', 'vivid', 'warm', 'cool', 'mono'] as const;
export type MotionColorGrade = (typeof MOTION_COLOR_GRADES)[number];
const MOTION_COLOR_GRADE_FILTERS: Record<MotionColorGrade, string> = {
  none: '',
  vivid: 'eq=saturation=1.35:contrast=1.06',
  warm: 'colorchannelmixer=rr=1.12:gg=1.02:bb=0.82',
  cool: 'colorchannelmixer=rr=0.88:gg=1.02:bb=1.18',
  mono: 'hue=s=0',
};
/** Edge-darkening (vignette) for the stills (none = flat frame, the
 * original). Applied per scene after the colour grade, before
 * captions/logo, so text and branding stay bright. Angles measured:
 * light keeps corners readable, strong is a clear cinema falloff. */
export const MOTION_VIGNETTES = ['none', 'light', 'strong'] as const;
export type MotionVignette = (typeof MOTION_VIGNETTES)[number];
const MOTION_VIGNETTE_FILTERS: Record<MotionVignette, string> = {
  none: '',
  light: 'vignette=angle=0.4',
  strong: 'vignette=angle=0.75',
};
/** Film grain for the stills (none = clean frame, the original).
 * Applied per scene after grade+vignette, before captions/logo, so
 * text stays clean. Temporal noise (allf=t) so it dances like film
 * instead of freezing; strengths measured on a solid still
 * (luma stdev ~5 light, ~11 strong before encoding). */
/** Brightness/contrast fix for the stills (none = as shot, the
 * original): brighter lifts a dark phone/AI still, darker tames a
 * blown-out one, contrast adds punch to a flat one. Applied per
 * scene before the colour grade, before captions/logo, so text and
 * branding keep their true levels. eq values measured on a muted
 * still: brightness +-0.08 moves the mean ~20 levels without
 * clipping the mid-tones. */
export const MOTION_IMAGE_TONES = ['none', 'brighter', 'darker', 'contrast'] as const;
export type MotionImageTone = (typeof MOTION_IMAGE_TONES)[number];
const MOTION_IMAGE_TONE_FILTERS: Record<MotionImageTone, string> = {
  none: '',
  brighter: 'eq=brightness=0.08:contrast=1.03',
  darker: 'eq=brightness=-0.08:contrast=1.03',
  contrast: 'eq=contrast=1.18:saturation=1.12',
};
/** Sharpening for soft/blurry stills (none = as shot, the original):
 * luma-only unsharp (chroma amount 0) so colours do not fringe.
 * Applied per scene after the tone fix, before the colour grade,
 * vignette and grain, before captions/logo, so text and branding
 * stay clean. Amounts measured on a sigma-2 blurred dark/light edge
 * rendered through the full chain: max edge gradient 32 (none) ->
 * 39 (light) -> 48 (strong) levels/px after encoding, overshoot
 * under 1 level, so no visible halo. */
export const MOTION_IMAGE_SHARPNESSES = ['none', 'light', 'strong'] as const;
export type MotionImageSharpness = (typeof MOTION_IMAGE_SHARPNESSES)[number];
const MOTION_IMAGE_SHARPNESS_FILTERS: Record<MotionImageSharpness, string> = {
  none: '',
  light: 'unsharp=5:5:0.8:5:5:0.0',
  strong: 'unsharp=5:5:1.6:5:5:0.0',
};
/** Denoising for noisy phone/AI stills (none = as shot, the
 * original): nlmeans keeps edges while flattening noise (hqdn3d
 * measured near-useless on a single still: flat-area luma stdev
 * 16.0 -> 15.4 even at high strength). Applied on the source still
 * after rotate/flip, before fitting and the camera move, so it runs
 * on the still rather than every output frame and sharpening/grade
 * work on the cleaned image; captions/logo are burned later and
 * stay clean. Strengths measured on a noise=alls=25 still with a
 * dark/light edge: flat stdev 16.0 (none) -> 11.1 (light, s=7) ->
 * 5.7 (strong, s=10), edge gradient preserved (118 -> 122/133). */
export const MOTION_IMAGE_DENOISES = ['none', 'light', 'strong'] as const;
export type MotionImageDenoise = (typeof MOTION_IMAGE_DENOISES)[number];
const MOTION_IMAGE_DENOISE_FILTERS: Record<MotionImageDenoise, string> = {
  none: '',
  light: 'nlmeans=s=7:p=5:r=9',
  strong: 'nlmeans=s=10:p=5:r=9',
};
export const MOTION_GRAINS = ['none', 'light', 'strong'] as const;
export type MotionGrain = (typeof MOTION_GRAINS)[number];
const MOTION_GRAIN_FILTERS: Record<MotionGrain, string> = {
  none: '',
  light: 'noise=alls=8:allf=t',
  strong: 'noise=alls=18:allf=t',
};
/** Playback progress bar burned onto the finished clip (none = no bar,
 * the original): an orange bar grows left-to-right with clip time, the
 * retention cue shorts editors add so viewers see the end coming.
 * Applied over captions/logo, under the whole-clip fade. */
export const MOTION_PROGRESS_BARS = ['none', 'bottom', 'top'] as const;
export type MotionProgressBar = (typeof MOTION_PROGRESS_BARS)[number];
/** Progress-bar colour (orange = the original bar): same brand palette
 * as the frame border plus the caption yellow, so the bar can match
 * the border/captions instead of clashing with them. */
export const MOTION_PROGRESS_BAR_COLORS = ['orange', 'navy', 'white', 'yellow'] as const;
export type MotionProgressBarColor = (typeof MOTION_PROGRESS_BAR_COLORS)[number];
export const MOTION_PROGRESS_BAR_COLOR_HEX: Record<MotionProgressBarColor, string> = {
  orange: '0xf97316', navy: '0x0b1f3a', white: '0xffffff', yellow: '0xffe600',
};
/** Brand frame border burned around the finished clip (none = no
 * border, the original): a solid colour frame in the Qualenova navy /
 * orange palette (or white) so a feed of shorts reads as one brand.
 * Applied over captions/logo/progress bar, under the whole-clip fade. */
export const MOTION_FRAME_BORDERS = ['none', 'orange', 'navy', 'white'] as const;
export type MotionFrameBorder = (typeof MOTION_FRAME_BORDERS)[number];
export const MOTION_FRAME_BORDER_COLORS: Record<Exclude<MotionFrameBorder, 'none'>, string> = {
  orange: '0xf97316', navy: '0x0b1f3a', white: '0xffffff',
};
/** Clockwise rotation for sideways phone stills (0 = as shot, the
 * original). Applied first in every scene chain, before fitting and
 * the camera move, so crop focus and pan act on the upright image;
 * captions/logo are burned later and stay readable. */
export const MOTION_IMAGE_ROTATIONS = [0, 90, 180, 270] as const;
export type MotionImageRotation = (typeof MOTION_IMAGE_ROTATIONS)[number];
const MOTION_IMAGE_ROTATION_FILTERS: Record<MotionImageRotation, string> = {
  0: '',
  90: 'transpose=1',
  180: 'hflip,vflip',
  270: 'transpose=2',
};
/** Camera-move strength for every scene: total zoom travel (zoom-in
 * 1 -> 1+zoom, zoom-out the reverse), pan travel as a fraction of the
 * pan range either side of centre, and the fixed zoom pans run at.
 * normal reproduces the original move exactly; static never moves. */
export const MOTION_INTENSITIES = {
  subtle: { zoom: 0.25, panTravel: 0.1, panZoom: 1.1 },
  normal: { zoom: 0.5, panTravel: 0.2, panZoom: 1.2 },
  strong: { zoom: 0.8, panTravel: 0.35, panZoom: 1.35 },
} as const;
export type MotionIntensity = keyof typeof MOTION_INTENSITIES;
/** Voice playback speed presets (atempo, pitch preserved): slow for
 * dense explanations, fast/faster for shorts pacing. normal = as
 * recorded, no filter at all. */
export const MOTION_VOICE_SPEEDS = {
  slow: 0.9, normal: 1, fast: 1.15, faster: 1.3,
} as const;
export type MotionVoiceSpeed = keyof typeof MOTION_VOICE_SPEEDS;
/** Voice clarity presets for phone-recorded narration: light cuts
 * low rumble (highpass 80Hz) and lifts presence (+3dB at 3.5kHz);
 * strong cuts deeper (120Hz), lifts more (+5dB) and denoises
 * (afftdn). off = as recorded, no filter at all. */
export const MOTION_VOICE_CLARITIES = {
  off: '',
  light: 'highpass=f=80,equalizer=f=3500:t=q:w=1:g=3,',
  strong: 'highpass=f=120,equalizer=f=3500:t=q:w=1:g=5,afftdn=nf=-25,',
} as const;
export type MotionVoiceClarity = keyof typeof MOTION_VOICE_CLARITIES;
/** Voice compression presets for phone narration that swings loud
 * and quiet: acompressor tames the loud parts, makeup gain lifts the
 * quiet parts, alimiter keeps peaks from clipping. light = gentle
 * evening (threshold -18dB, 3:1, +6dB makeup); strong pulls quiet
 * speech up close to loud speech (threshold -24dB, 6:1, +12dB
 * makeup). off = as recorded, no filter at all. Unlike loudnorm
 * (whole-take level), this evens moment-to-moment swings. */
export const MOTION_VOICE_COMPRESSIONS = {
  off: '',
  light: 'acompressor=threshold=0.125:ratio=3:attack=20:release=250:makeup=2,alimiter=limit=0.95,',
  strong: 'acompressor=threshold=0.063:ratio=6:attack=10:release=200:makeup=4,alimiter=limit=0.95,',
} as const;
export type MotionVoiceCompression = keyof typeof MOTION_VOICE_COMPRESSIONS;
/** Voice denoise presets for phone narration recorded near a fan or
 * in a noisy room: afftdn FFT denoise. light = nr=18dB against a
 * -35dB floor (room hiss drops, speech untouched); strong = nr=24dB
 * against -30dB for loud steady noise. off = as recorded, no filter
 * at all. Runs first on the voice chain so clarity/trim/compression
 * react to the cleaned speech, not the noise. Measured on white
 * noise at -30.8dB mean: light -37.0dB, strong -47.9dB, a 440Hz
 * tone at the same level passes unchanged. */
export const MOTION_VOICE_DENOISES = {
  off: '',
  light: 'afftdn=nr=18:nf=-35,',
  strong: 'afftdn=nr=24:nf=-30,',
} as const;
export type MotionVoiceDenoise = keyof typeof MOTION_VOICE_DENOISES;
/** Voice de-ess presets for harsh s/sh sibilance (phone mics and TTS
 * exaggerate it, and the clarity presence lift can too): ffmpeg
 * deesser. light = i=0.25/m=0.3, strong = i=0.4/m=0.5. off = as
 * recorded, no filter at all. Runs after clarity (so it tames what
 * the presence lift raised) and before compression (whose makeup
 * gain would raise the ess again). Measured on a 200Hz tone plus
 * 6-10kHz ess bursts: light drops the ess band ~7dB, strong ~17dB,
 * the tone band is unchanged in both. */
export const MOTION_VOICE_DEESSES = {
  off: '',
  light: 'deesser=i=0.25:m=0.3,',
  strong: 'deesser=i=0.4:m=0.5,',
} as const;
export type MotionVoiceDeess = keyof typeof MOTION_VOICE_DEESSES;
/** Voice warmth presets for thin phone/TTS narration: ffmpeg bass
 * shelf at 200Hz adds low-end body without touching the speech
 * band. light = +3dB, strong = +6dB. off = as recorded, no filter
 * at all. Runs after de-ess and before trim/compression (whose
 * limiter catches any low-end peaks the shelf raised). Measured on
 * a 100Hz + 1kHz mix: light lifts the low band ~2.8dB, strong
 * ~5.6dB, the 1kHz band is unchanged in both. */
export const MOTION_VOICE_WARMTHS = {
  off: '',
  light: 'bass=g=3:f=200:w=0.5,',
  strong: 'bass=g=6:f=200:w=0.5,',
} as const;
export type MotionVoiceWarmth = keyof typeof MOTION_VOICE_WARMTHS;
/** Voice body presets for hollow phone/TTS narration: peaking EQ
 * lift centred at 400Hz (Q 0.8), the low-mid band that makes a
 * voice feel full rather than thin — warmth's 200Hz shelf adds
 * low weight but leaves the chest band empty. light = +3dB,
 * strong = +6dB. off = as recorded, no filter at all. Runs after
 * warmth and before the gate/trim/compression, so the fuller
 * voice is what gets gated and levelled. */
export const MOTION_VOICE_BODIES = {
  off: '',
  light: 'equalizer=f=400:t=q:w=0.8:g=3,',
  strong: 'equalizer=f=400:t=q:w=0.8:g=6,',
} as const;
export type MotionVoiceBody = keyof typeof MOTION_VOICE_BODIES;
/** Voice brightness presets for dull phone/TTS narration: ffmpeg
 * treble shelf at 8kHz adds air above the clarity presence lift
 * (3.5kHz) without touching the speech band. light = +3dB,
 * strong = +6dB. off = as recorded, no filter at all. Runs after
 * body and before the gate/trim/compression, so the brighter
 * voice is what gets gated and levelled; de-ess already ran, so
 * harsh sibilance is tamed before the air lift. */
export const MOTION_VOICE_BRIGHTNESSES = {
  off: '',
  light: 'treble=g=3:f=8000:w=0.5,',
  strong: 'treble=g=6:f=8000:w=0.5,',
} as const;
export type MotionVoiceBrightness = keyof typeof MOTION_VOICE_BRIGHTNESSES;
/** Voice softness presets for harsh phone/TTS narration: lowpass
 * cutoff in Hz that takes the brittle top end off above the speech
 * band. light = 9000Hz, strong = 6000Hz (consonants survive).
 * off = as recorded, no filter at all. Runs after brightness, so
 * softness can tame an over-bright lift, and before the
 * gate/trim/compression, so the softened voice is what gets gated
 * and levelled. */
export const MOTION_VOICE_SOFTNESSES = {
  off: 0, light: 9000, strong: 6000,
} as const;
export type MotionVoiceSoftness = keyof typeof MOTION_VOICE_SOFTNESSES;
/** Voice noise-gate presets for room noise between sentences (fan,
 * AC, street bleed in the pauses): ffmpeg agate ducks anything
 * below the threshold. light = threshold 0.025/range 0.15,
 * strong = 0.04/0.02. off = as recorded, no filter at all. Runs
 * after warmth and before trim/compression (so the silence trim
 * sees gated pauses and makeup gain does not raise the room back).
 * Measured on a loud tone then a quiet tone 28dB below it: light
 * drops the quiet part ~16dB, strong ~32dB, the loud part is
 * unchanged in both. */
export const MOTION_VOICE_GATES = {
  off: '',
  light: 'agate=threshold=0.025:range=0.15:ratio=4:attack=5:release=200,',
  strong: 'agate=threshold=0.04:range=0.02:ratio=8:attack=5:release=200,',
} as const;
export type MotionVoiceGate = keyof typeof MOTION_VOICE_GATES;
/** Voice reverb presets for dry phone/TTS narration: ffmpeg aecho
 * multi-tap early reflections (not a feedback echo) give the voice
 * a small-room sense of space. light = taps at 40/90/150ms decaying
 * 0.18/0.10/0.05, strong = 50/110/190/290ms at 0.32/0.22/0.14/0.07,
 * both through a limiter so stacked taps never clip. off = as
 * recorded, no filter at all. Runs after gate/trim/compression (so
 * room noise in pauses is not reverberated and the tail is not
 * trimmed away) and before speed/loudnorm. Measured on a 0.5s tone
 * then silence: dry tail is silent, light tail RMS -57.8dB, strong
 * -42.7dB, the tone itself stays within ~1dB of dry. */
export const MOTION_VOICE_REVERBS = {
  off: '',
  light: 'aecho=1:1:40|90|150:0.18|0.10|0.05,alimiter=limit=0.95,',
  strong: 'aecho=1:1:50|110|190|290:0.32|0.22|0.14|0.07,alimiter=limit=0.95,',
} as const;
export type MotionVoiceReverb = keyof typeof MOTION_VOICE_REVERBS;
/** Voice pitch presets: shift narration pitch without changing its
 * length (asetrate resamples the take at a shifted rate, aresample
 * brings it back to 44100, atempo by the inverse factor restores the
 * duration) — a deeper character voice, or disguising the speaker.
 * lower = -2 semitones, deep = -4, higher = +2. off = as recorded,
 * no filter at all. Runs after reverb and before speed/loudnorm, so
 * pacing and loudness work on the shifted voice. Universal ffmpeg
 * filters only (no rubberband dependency on the Windows build). */
export const MOTION_VOICE_PITCHES = {
  off: '',
  lower: 'asetrate=39289,aresample=44100,atempo=1.122462,',
  deep: 'asetrate=35002,aresample=44100,atempo=1.259921,',
  higher: 'asetrate=49501,aresample=44100,atempo=0.890899,',
} as const;
export type MotionVoicePitch = keyof typeof MOTION_VOICE_PITCHES;
/** Trim silence off both ends of the voice (silenceremove, then the
 * same again reversed for the tail), keeping 0.15s of breath so the
 * first word is not clipped. Off = as recorded, no filter at all. */
const MOTION_VOICE_TRIM_SILENCE_FILTER =
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,'
  + 'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,';
/** Voice start delay presets in seconds: let the hook visual land
 * before narration starts. none = starts with the clip, no filter. */
export const MOTION_VOICE_DELAYS = {
  none: 0, half: 0.5, one: 1, two: 2,
} as const;
export type MotionVoiceDelay = keyof typeof MOTION_VOICE_DELAYS;
/** Music start presets in seconds into the track: skip a slow intro
 * and land on the good part. start = from the beginning, no filter. */
export const MOTION_MUSIC_STARTS = {
  start: 0, skip5: 5, skip15: 15, skip30: 30,
} as const;
export type MotionMusicStart = keyof typeof MOTION_MUSIC_STARTS;
/** Music softness presets: lowpass cutoff in Hz that takes the harsh
 * top end (cymbals, bright synths) off the bed so it stops fighting
 * the narration's sibilance. off = as recorded, no filter. */
export const MOTION_MUSIC_SOFTNESSES = {
  off: 0, light: 10000, strong: 5000,
} as const;
export type MotionMusicSoftness = keyof typeof MOTION_MUSIC_SOFTNESSES;
/** Music bass-cut presets: highpass cutoff in Hz that takes the heavy
 * low end (kick, sub bass) off the bed so it stops masking the
 * narration's body and rattling phone speakers. off = as recorded. */
export const MOTION_MUSIC_BASSES = {
  off: 0, light: 90, strong: 200,
} as const;
export type MotionMusicBass = keyof typeof MOTION_MUSIC_BASSES;
/** Music voice-space presets: peaking EQ dip in dB centred at 2.5kHz
 * (Q 0.8), the band where narration intelligibility lives, so the bed
 * leaves room for the voice without turning the whole track down.
 * off = as recorded. */
export const MOTION_MUSIC_MIDS = {
  off: 0, light: -4, strong: -8,
} as const;
export type MotionMusicMid = keyof typeof MOTION_MUSIC_MIDS;
/** Music brightness presets: treble shelf at 6kHz lifts a dull,
 * muffled bed (old MP3, lo-fi loop) so it sparkles again under the
 * narration. light = +3dB, strong = +6dB. off = as recorded, no
 * filter at all. Runs before the softness lowpass, so softness can
 * still tame the top end if both are on. */
export const MOTION_MUSIC_BRIGHTNESSES = {
  off: '',
  light: 'treble=g=3:f=6000:w=0.5,',
  strong: 'treble=g=6:f=6000:w=0.5,',
} as const;
export type MotionMusicBrightness = keyof typeof MOTION_MUSIC_BRIGHTNESSES;
/** Music warmth presets: bass shelf at 150Hz lifts a thin, tinny bed
 * (phone-recorded loop, old MP3) so it gains body under the
 * narration. light = +3dB, strong = +6dB. off = as recorded, no
 * filter at all. Runs before the bass-cut highpass, so the cut can
 * still tame the low end if both are on. */
export const MOTION_MUSIC_WARMTHS = {
  off: '',
  light: 'bass=g=3:f=150:w=0.5,',
  strong: 'bass=g=6:f=150:w=0.5,',
} as const;
export type MotionMusicWarmth = keyof typeof MOTION_MUSIC_WARMTHS;
/** Music presence presets: peaking EQ lift in dB centred at 2.5kHz
 * (Q 0.8) that brings a dull, buried bed forward when there is no
 * narration to protect (music-only short, intro/outro) — the mirror
 * of the voice-space dip. light = +3dB, strong = +6dB. off = as
 * recorded, no filter at all. Runs after the voice-space dip, so
 * the two can net out if both are on. */
export const MOTION_MUSIC_PRESENCES = {
  off: 0, light: 3, strong: 6,
} as const;
export type MotionMusicPresence = keyof typeof MOTION_MUSIC_PRESENCES;
/** Music body presets: peaking EQ lift in dB centred at 400Hz
 * (Q 0.8), the low-mid band that makes a bed feel full rather than
 * hollow — warmth's 150Hz shelf adds sub weight but leaves a thin,
 * phone-recorded loop empty in the middle. light = +3dB,
 * strong = +6dB. off = as recorded, no filter at all. Runs after
 * the presence lift, same spot in the chain. */
export const MOTION_MUSIC_BODIES = {
  off: 0, light: 3, strong: 6,
} as const;
export type MotionMusicBody = keyof typeof MOTION_MUSIC_BODIES;
/** Music stereo-width presets: crossfeed share blended from the
 * opposite channel, narrowing a wide bed toward the centre so it
 * stops wrapping around the narration on headphones. Centre content
 * is untouched (own + cross = 1); off = as recorded, no filter. */
export const MOTION_MUSIC_WIDTHS = {
  off: '',
  light: 'aformat=channel_layouts=stereo,pan=stereo|c0=0.75*c0+0.25*c1|c1=0.25*c0+0.75*c1,',
  strong: 'aformat=channel_layouts=stereo,pan=stereo|c0=0.6*c0+0.4*c1|c1=0.4*c0+0.6*c1,',
} as const;
export type MotionMusicWidth = keyof typeof MOTION_MUSIC_WIDTHS;
/** Music fade presets: fade in/out length in seconds at the clip
 * edges. normal = the original fixed 1s fade; none starts/stops the
 * bed hard (punchy shorts); long eases a calm bed in and out. The
 * length is capped at half the clip so short clips never overlap. */
export const MOTION_MUSIC_FADES = {
  none: 0, short: 0.3, normal: 1, long: 2.5,
} as const;
export type MotionMusicFade = keyof typeof MOTION_MUSIC_FADES;
/** Music loudness target (LUFS) when musicNormalize is on: quieter
 * than the voice target (-16) so the bed lands under narration at
 * the same music-volume setting whatever file he picked. */
export const MOTION_MUSIC_NORMALIZE_LUFS = -23;
/** Music compression presets for a bed that swings between quiet
 * verses and loud hits: acompressor tames the hits that would cover
 * the narration, makeup gain lifts the quiet parts so they do not
 * vanish under it, alimiter keeps peaks from clipping. Gentler than
 * the voice presets (music arrives mastered): light = threshold
 * -12dB, 2:1, +3dB makeup; strong = -18dB, 4:1, +8dB makeup.
 * off = as recorded, no filter at all. Unlike musicNormalize
 * (whole-track level), this evens moment-to-moment swings. */
export const MOTION_MUSIC_COMPRESSIONS = {
  off: '',
  light: 'acompressor=threshold=0.25:ratio=2:attack=20:release=300:makeup=1.4,alimiter=limit=0.95,',
  strong: 'acompressor=threshold=0.125:ratio=4:attack=10:release=250:makeup=2.5,alimiter=limit=0.95,',
} as const;
export type MotionMusicCompression = keyof typeof MOTION_MUSIC_COMPRESSIONS;
/** Music tempo presets (atempo factor, pitch unchanged): slower
 * calms a bed under a reflective short, faster/faster still lift
 * the energy or line the beat up with faster cuts. The head trims
 * total*factor source seconds so the retimed bed still covers the
 * whole clip; normal = as recorded, no filter, original trim. */
export const MOTION_MUSIC_TEMPOS = {
  slower: 0.9, normal: 1, faster: 1.1, fastest: 1.25,
} as const;
export type MotionMusicTempo = keyof typeof MOTION_MUSIC_TEMPOS;
/** Music pitch presets: shift the bed's pitch without changing its
 * length or tempo (asetrate + aresample + inverse atempo, same
 * universal-filter route as voice pitch) — drop a bright bed under
 * a serious short, or lift a dull one. lower = -2 semitones,
 * deep = -4, higher = +2. off = as recorded, no filter at all.
 * Runs right after tempo and before tone shaping, so bass/mid/
 * softness/compression work on the shifted bed. */
export const MOTION_MUSIC_PITCHES = {
  off: '',
  lower: 'asetrate=39289,aresample=44100,atempo=1.122462,',
  deep: 'asetrate=35002,aresample=44100,atempo=1.259921,',
  higher: 'asetrate=49501,aresample=44100,atempo=0.890899,',
} as const;
export type MotionMusicPitch = keyof typeof MOTION_MUSIC_PITCHES;
/** Music reverb presets: aecho taps give a dry bed some room — light
 * for a small-room feel, strong for a hall — with a limiter so the
 * summed taps never clip. off = as recorded, no filter at all.
 * Runs after pitch and before tone shaping (bass/mid/softness/
 * width/compression/normalize) so they all work on the reverbed
 * bed; the loop/fade/ducking paths are untouched. Universal
 * ffmpeg filters only. */
export const MOTION_MUSIC_REVERBS = {
  off: '',
  light: 'aecho=1:1:60|130|220:0.16|0.09|0.05,alimiter=limit=0.95,',
  strong: 'aecho=1:1:70|150|260|400:0.30|0.20|0.12|0.06,alimiter=limit=0.95,',
} as const;
export type MotionMusicReverb = keyof typeof MOTION_MUSIC_REVERBS;
/** Music start-delay presets in seconds: let the hook land in
 * silence (or voice alone) before the bed enters. none = starts
 * with the clip, no filter at all. The delay runs after loudnorm
 * so the leading silence never skews the loudness measurement, and
 * the stream is re-trimmed to the clip length so the fades and
 * the mix still see a full-length bed; the fade-in moves to the
 * delayed entry instead of wasting itself on the silence. */
export const MOTION_MUSIC_DELAYS = {
  none: 0, half: 0.5, one: 1, two: 2,
} as const;
export type MotionMusicDelay = keyof typeof MOTION_MUSIC_DELAYS;
/** Music ducking strength presets (sidechaincompress parameters):
 * how far the bed drops under the voice. normal is the original
 * fixed setting byte for byte; light keeps more of the bed under
 * speech, strong pushes it much further down and holds it longer
 * between words. Only applies when musicDucking is on. */
export const MOTION_MUSIC_DUCKING_STRENGTHS = {
  light: 'threshold=0.04:ratio=4:attack=30:release=250',
  normal: 'threshold=0.02:ratio=8:attack=20:release=350',
  strong: 'threshold=0.01:ratio=12:attack=10:release=500',
} as const;
export type MotionMusicDuckingStrength = keyof typeof MOTION_MUSIC_DUCKING_STRENGTHS;
/** Whole-mix audio fade in/out length when audioFade is on. */
export const MOTION_AUDIO_FADE_SECONDS = 0.5;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']);
const MAX_JSON = 32 * 1024;
const RENDER_TIMEOUT_MS = 5 * 60_000;

export interface MotionSceneRequest {
  src: string;
  motion: MotionKind;
  /** Seconds for this scene (its own, or the request-wide default). */
  durationSeconds: number;
  /** Optional caption burned onto this scene (Arabic shapes via libass). */
  caption?: string;
}

export interface MotionVideoRequest {
  /** First scene's src (kept for single-image callers). */
  src: string;
  scenes: MotionSceneRequest[];
  /** Optional voice track from the media pool, fitted to the clip. */
  audioSrc?: string;
  /** Optional background-music track: looped, faded, mixed under voice. */
  musicSrc?: string;
  /** Background-music gain 0–1 (default MOTION_DEFAULT_MUSIC_VOLUME). */
  musicVolume: number;
  /** Voice gain 0–1.5 (default 1, as recorded). */
  voiceVolume: number;
  /** Duck music under the voice via sidechain (default false). */
  musicDucking: boolean;
  /** Even out voice loudness with loudnorm (default false). */
  voiceNormalize: boolean;
  /** Voice playback speed preset (default normal, as recorded). */
  voiceSpeed: MotionVoiceSpeed;
  /** Voice clarity preset (default off, as recorded). */
  voiceClarity: MotionVoiceClarity;
  /** Trim silence off both ends of the voice (default false). */
  voiceTrimSilence: boolean;
  /** Voice compression preset (default off, as recorded). */
  voiceCompression: MotionVoiceCompression;
  /** Voice denoise preset (default off, as recorded). */
  voiceDenoise: MotionVoiceDenoise;
  /** Voice de-ess preset (default off, as recorded). */
  voiceDeess: MotionVoiceDeess;
  /** Voice warmth preset (default off, as recorded). */
  voiceWarmth: MotionVoiceWarmth;
  /** Voice body preset (default off, as recorded). */
  voiceBody: MotionVoiceBody;
  /** Voice brightness preset (default off, as recorded). */
  voiceBrightness: MotionVoiceBrightness;
  /** Voice softness preset (default off, as recorded). */
  voiceSoftness: MotionVoiceSoftness;
  /** Voice noise-gate preset (default off, as recorded). */
  voiceGate: MotionVoiceGate;
  /** Voice reverb preset (default off, as recorded). */
  voiceReverb: MotionVoiceReverb;
  /** Voice pitch preset (default off, as recorded). */
  voicePitch: MotionVoicePitch;
  /** Voice start delay preset (default none, starts with the clip). */
  voiceDelay: MotionVoiceDelay;
  /** Music start preset (default start, from the track beginning). */
  musicStart: MotionMusicStart;
  /** Music softness preset (default off, as recorded). */
  musicSoftness: MotionMusicSoftness;
  /** Music bass-cut preset (default off, as recorded). */
  musicBass: MotionMusicBass;
  /** Music voice-space (mid dip) preset (default off, as recorded). */
  musicMid: MotionMusicMid;
  /** Music brightness preset (default off, as recorded). */
  musicBrightness: MotionMusicBrightness;
  /** Music warmth preset (default off, as recorded). */
  musicWarmth: MotionMusicWarmth;
  /** Music presence preset (default off, as recorded). */
  musicPresence: MotionMusicPresence;
  /** Music body preset (default off, as recorded). */
  musicBody: MotionMusicBody;
  /** Music stereo-width preset (default off, as recorded). */
  musicWidth: MotionMusicWidth;
  /** Music fade preset (default normal, the original 1s fade). */
  musicFade: MotionMusicFade;
  /** Even out music loudness with loudnorm (default false). */
  musicNormalize: boolean;
  /** Music compression preset (default off, as recorded). */
  musicCompression: MotionMusicCompression;
  /** Music tempo preset (default normal, as recorded). */
  musicTempo: MotionMusicTempo;
  /** Music pitch preset (default off, as recorded). */
  musicPitch: MotionMusicPitch;
  musicReverb: MotionMusicReverb;
  musicDelay: MotionMusicDelay;
  /** Ducking strength when musicDucking is on (default normal). */
  musicDuckingStrength: MotionMusicDuckingStrength;
  /** Fade the finished audio mix in/out (default false, hard start/end). */
  audioFade: boolean;
  /** Seconds per scene. */
  durationSeconds: number;
  /** Default camera move for scenes that do not name their own. */
  motion: MotionKind;
  ratio: MotionRatio;
  /** Output resolution (default standard, the original size). */
  quality: MotionQuality;
  /** Burned-caption look (defaults reproduce the original style). */
  captionSize: MotionCaptionSize;
  captionPosition: MotionCaptionPosition;
  captionBoxed: boolean;
  captionColor: MotionCaptionColor;
  captionOutline: MotionCaptionOutline;
  captionShadow: MotionCaptionShadow;
  captionBoxOpacity: MotionCaptionBoxOpacity;
  captionLift: MotionCaptionLift;
  captionWidth: MotionCaptionWidth;
  captionAlign: MotionCaptionAlign;
  /** How scenes join (default fade, the original crossfade). */
  transition: MotionTransition;
  /** Join overlap speed (default normal = the original 0.5s). */
  transitionSpeed: MotionTransitionSpeed;
  /** Optional brand logo image from the pool, overlaid on every frame. */
  logoSrc?: string;
  logoPosition: MotionLogoPosition;
  logoSize: MotionLogoSize;
  /** Logo opacity 0–1 (1 = as-is, lower = watermark). */
  logoOpacity: number;
  /** Whole-clip fade in/out (default none). */
  clipFade: MotionClipFade;
  /** Still fitting when its aspect differs from the frame (default crop). */
  imageFit: MotionImageFit;
  /** Cover-crop focal point (default center, the original crop). */
  cropFocus: MotionCropFocus;
  /** Camera-move strength for all scenes (default normal, the original). */
  motionIntensity: MotionIntensity;
  /** Output frame rate (default 30, the original). */
  frameRate: MotionFrameRate;
  /** Colour-grade preset for the stills (default none). */
  colorGrade: MotionColorGrade;
  /** Edge-darkening vignette for the stills (default none). */
  vignette: MotionVignette;
  /** Film grain for the stills (default none). */
  grain: MotionGrain;
  /** Brightness/contrast fix for the stills (default none). */
  imageTone: MotionImageTone;
  /** Sharpening for soft stills (default none). */
  imageSharpness: MotionImageSharpness;
  /** Denoising for noisy stills (default none). */
  imageDenoise: MotionImageDenoise;
  /** Playback progress bar on the finished clip (default none). */
  progressBar: MotionProgressBar;
  /** Progress-bar colour (default orange, the original bar). */
  progressBarColor: MotionProgressBarColor;
  /** Brand frame border around the finished clip (default none). */
  frameBorder: MotionFrameBorder;
  /** Mirror the stills horizontally (selfie fix; captions/logo stay). */
  flipHorizontal: boolean;
  /** Clockwise rotation for sideways stills (default 0, as shot). */
  imageRotation: MotionImageRotation;
  /** Burn a scene counter (e.g. 2/5) at the top left (default false). */
  sceneCounter: boolean;
  /** Brand text burned top-center for the whole clip (empty = none). */
  brandText: string;
  /** Big hook title burned center-screen over the first scene (empty = none). */
  hookText: string;
  /** Call-to-action burned over the last scene (empty = none). */
  ctaText: string;
  /** Whole clip length after crossfades. */
  totalSeconds: number;
}

/** Whole clip length: scenes back to back minus the crossfade overlaps. */
export function motionTotalSeconds(
  sceneCount: number, perSceneSeconds: number, crossfadeSeconds?: number,
): number;
export function motionTotalSeconds(sceneSeconds: number[], crossfadeSeconds?: number): number;
export function motionTotalSeconds(
  a: number | number[], perSceneSeconds?: number, crossfadeSeconds = MOTION_CROSSFADE_SECONDS,
): number {
  // Array form passes the overlap as the second argument.
  const overlap = Array.isArray(a) ? (perSceneSeconds ?? MOTION_CROSSFADE_SECONDS) : crossfadeSeconds;
  const durations = Array.isArray(a) ? a : Array.from({ length: a }, () => perSceneSeconds ?? 0);
  if (durations.length <= 1) return durations[0] ?? 0;
  return durations.reduce((sum, d) => sum + d, 0)
    - (durations.length - 1) * overlap;
}

/** Start time of each scene on the joined timeline (crossfades overlap). */
export function motionSceneStarts(
  sceneSeconds: number[], crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): number[] {
  const starts: number[] = [];
  let t = 0;
  sceneSeconds.forEach((d, i) => { starts.push(t); t += d - (i < sceneSeconds.length - 1 ? crossfadeSeconds : 0); });
  return starts;
}

function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** Escape user text for an ASS Dialogue line: no override tags, \N breaks. */
export function escapeAssText(text: string): string {
  return text
    .replace(/[\\{}]/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\\N');
}

/**
 * ASS subtitle track burning one caption per scene. libass does Arabic
 * shaping/bidi and line wrapping; Cairo is named first (bundled in the app)
 * with system Arabic font fallback. Caption i runs from its scene start to
 * the crossfade midpoint so two captions never overlap. Null when no scene
 * carries a caption.
 */
export function buildMotionAss(args: {
  captions: (string | undefined)[];
  ratio: MotionRatio;
  /** Seconds per scene, same order as captions. */
  sceneSeconds: number[];
  captionSize?: MotionCaptionSize;
  captionPosition?: MotionCaptionPosition;
  captionBoxed?: boolean;
  captionColor?: MotionCaptionColor;
  captionOutline?: MotionCaptionOutline;
  captionShadow?: MotionCaptionShadow;
  captionBoxOpacity?: MotionCaptionBoxOpacity;
  captionLift?: MotionCaptionLift;
  captionWidth?: MotionCaptionWidth;
  captionAlign?: MotionCaptionAlign;
  /** Join overlap seconds (default the original 0.5s). */
  transitionSeconds?: number;
  /** Output resolution; caption metrics scale with the frame. */
  quality?: MotionQuality;
  /** Also burn a scene counter (2/5) top-left, caption or not. */
  sceneCounter?: boolean;
  /** Brand text burned top-center for the whole clip, caption or not. */
  brandText?: string;
  /** Big hook title burned center-screen over the first scene only. */
  hookText?: string;
  /** Call-to-action burned above the captions over the last scene only. */
  ctaText?: string;
}): string | null {
  const { width, height } = motionDimensions(args.ratio, args.quality);
  const overlap = args.transitionSeconds ?? MOTION_CROSSFADE_SECONDS;
  const total = motionTotalSeconds(args.sceneSeconds, overlap);
  const starts = motionSceneStarts(args.sceneSeconds, overlap);
  const events: string[] = [];
  args.captions.forEach((caption, i) => {
    const text = caption ? escapeAssText(caption) : '';
    const start = starts[i] + (i === 0 ? 0 : overlap / 2);
    const end = i === args.captions.length - 1
      ? total
      : starts[i + 1] + overlap / 2;
    if (text) {
      events.push(
        `Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,${text}`);
    }
    if (args.sceneCounter) {
      // List-video cue (2/5): same timing boundaries as the caption, so
      // it flips mid-crossfade with the scene it counts.
      events.push(
        `Dialogue: 1,${assTime(start)},${assTime(end)},SceneCounter,,0,0,0,,${i + 1}/${args.captions.length}`);
    }
  });
  const hook = args.hookText ? escapeAssText(args.hookText.replace(/\s+/g, ' ')) : '';
  if (hook && args.captions.length > 0) {
    // First scene only: the opening hook that stops the scroll, gone
    // by the crossfade midpoint into scene two (or clip end if single).
    const hookEnd = args.captions.length > 1 ? starts[1] + overlap / 2 : total;
    events.push(
      `Dialogue: 2,${assTime(0)},${assTime(hookEnd)},HookText,,0,0,0,,${hook}`);
  }
  const cta = args.ctaText ? escapeAssText(args.ctaText.replace(/\s+/g, ' ')) : '';
  if (cta && args.captions.length > 0) {
    // Last scene only: the closing call to action, starting at the
    // crossfade midpoint into the final scene (second half if single,
    // so it never fights the hook) and holding to the clip end.
    const last = args.captions.length - 1;
    const ctaStart = last > 0 ? starts[last] + overlap / 2 : total / 2;
    events.push(
      `Dialogue: 2,${assTime(ctaStart)},${assTime(total)},CtaText,,0,0,0,,${cta}`);
  }
  const brand = args.brandText ? escapeAssText(args.brandText.replace(/\s+/g, ' ')) : '';
  if (brand) {
    // One event for the whole clip, above captions/counter layer order
    // aside: it is the channel handle, readable start to finish.
    events.push(
      `Dialogue: 1,${assTime(0)},${assTime(total)},BrandText,,0,0,0,,${brand}`);
  }
  if (events.length === 0) return null;
  const sizeFactor = { small: 0.05, medium: 0.07, large: 0.09 }[args.captionSize ?? 'medium'];
  const fontSize = Math.round(width * sizeFactor);
  const position = args.captionPosition ?? 'bottom';
  const alignment = {
    bottom: { left: 1, center: 2, right: 3 },
    middle: { left: 4, center: 5, right: 6 },
    top: { left: 7, center: 8, right: 9 },
  }[position][args.captionAlign ?? 'center'];
  const marginV = position === 'middle' ? 0 : Math.round(
    height * 0.09 * MOTION_CAPTION_LIFT_FACTORS[args.captionLift ?? 'normal']);
  const marginH = Math.round(
    width * MOTION_CAPTION_WIDTH_MARGINS[args.captionWidth ?? 'normal']);
  // Boxed: BorderStyle 3 draws an opaque box (OutlineColour; opaque so
  // wrapped lines' boxes overlap invisibly) padded
  // by the Outline width; plain keeps the original outline-only look.
  const boxed = args.captionBoxed === true;
  // ASS colours are &HAABBGGRR. Navy text flips to a white outline/box so
  // it stays readable on light stills; the rest keep the black outline.
  const { primary, outlineColour } = {
    white: { primary: '&H00FFFFFF', outlineColour: '&H00000000' },
    yellow: { primary: '&H0000E6FF', outlineColour: '&H00000000' },
    orange: { primary: '&H001A7AFF', outlineColour: '&H00000000' },
    navy: { primary: '&H003A1F0B', outlineColour: '&H00FFFFFF' },
  }[args.captionColor ?? 'white'];
  const borderStyle = boxed ? 3 : 1;
  // Box opacity rides OutlineColour's alpha byte (BorderStyle 3 box);
  // plain captions and the solid default keep the opaque original.
  const boxAlpha = boxed
    ? MOTION_CAPTION_BOX_ALPHA[args.captionBoxOpacity ?? 'solid'] : '00';
  const captionOutlineColour = `&H${boxAlpha}${outlineColour.slice(4)}`;
  const baseOutline = boxed
    ? Math.max(4, Math.round(fontSize / 8))
    : Math.max(2, Math.round(fontSize / 12));
  const outline = Math.max(1, Math.round(
    baseOutline * MOTION_CAPTION_OUTLINE_FACTORS[args.captionOutline ?? 'normal']));
  const shadow = {
    none: 0,
    light: Math.max(1, Math.round(fontSize / 25)),
    strong: Math.max(2, Math.round(fontSize / 12)),
  }[args.captionShadow ?? 'none'];
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Caption,Cairo,${fontSize},${primary},&H000000FF,${captionOutlineColour},&H80000000,-1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},${alignment},${marginH},${marginH},${marginV},1`,
    // Counter badge: white bold on an opaque black box (BorderStyle 3,
    // outline = box padding), top-left clear of the default logo corner.
    ...(args.sceneCounter
      ? [`Style: SceneCounter,Cairo,${Math.round(width * 0.045)},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,3,${Math.max(4, Math.round(width * 0.012))},0,7,${Math.round(width * 0.04)},${Math.round(width * 0.04)},${Math.round(height * 0.03)},1`]
      : []),
    // Brand text: semi-opaque white bold with a dark outline, top-center
    // clear of the counter (top-left) and default logo corner (top-right).
    // Hook title: large white bold on an opaque black box, centered so
    // it reads over any still and clear of captions/brand/counter.
    ...(hook
      ? [`Style: HookText,Cairo,${Math.round(width * 0.085)},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,3,${Math.max(6, Math.round(width * 0.018))},0,5,${Math.round(width * 0.08)},${Math.round(width * 0.08)},0,1`]
      : []),
    // CTA: white bold on an opaque orange box above the caption zone,
    // so the closing ask reads as a button, clear of hook/brand/counter.
    ...(cta
      ? [`Style: CtaText,Cairo,${Math.round(width * 0.065)},&H00FFFFFF,&H000000FF,&H001A7AFF,&H80000000,-1,0,0,0,100,100,0,0,3,${Math.max(6, Math.round(width * 0.016))},0,2,${Math.round(width * 0.08)},${Math.round(width * 0.08)},${Math.round(height * 0.18)},1`]
      : []),
    ...(brand
      ? [`Style: BrandText,Cairo,${Math.round(width * 0.04)},&H40FFFFFF,&H000000FF,&H80000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(width * 0.005))},0,8,${Math.round(width * 0.06)},${Math.round(width * 0.06)},${Math.round(height * 0.03)},1`]
      : []),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');
}

function parseMotion(value: unknown, fallback: MotionKind): MotionKind {
  const motion = String(value ?? fallback) as MotionKind;
  if (!MOTION_KINDS.includes(motion)) throw new Error(`motion must be one of ${MOTION_KINDS.join(', ')}`);
  return motion;
}

function parseSceneSrc(value: unknown): string {
  const src = String(value ?? '').trim();
  const name = uploadNameFromSrc(src);
  if (!name) throw new Error('scene src must be /media/uploads/<safe-name>');
  if (!IMAGE_EXTS.has(extname(name).toLowerCase())) {
    throw new Error('motion video needs still images (png/jpg/webp)');
  }
  return src;
}

function parseDuration(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < MOTION_MIN_SECONDS || seconds > MOTION_MAX_SECONDS) {
    throw new Error(`durationSeconds must be ${MOTION_MIN_SECONDS}–${MOTION_MAX_SECONDS}`);
  }
  return seconds;
}

function parseCaption(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const caption = String(value).trim();
  if (!caption) return undefined;
  if (caption.length > MOTION_MAX_CAPTION_CHARS) {
    throw new Error(`caption must be at most ${MOTION_MAX_CAPTION_CHARS} characters`);
  }
  return caption;
}

function parseAudioSrc(value: unknown, field: string): string | undefined {
  if (value === undefined || String(value).trim() === '') return undefined;
  const src = String(value).trim();
  const name = uploadNameFromSrc(src);
  if (!name) throw new Error(`${field} must be /media/uploads/<safe-name>`);
  if (!AUDIO_EXTS.has(extname(name).toLowerCase())) {
    throw new Error(`${field} must be an audio file (mp3/wav/m4a/aac/ogg/flac)`);
  }
  return src;
}

function parseMusicVolume(value: unknown): number {
  if (value === undefined || value === null || value === '') return MOTION_DEFAULT_MUSIC_VOLUME;
  const v = Number(value);
  if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error('musicVolume must be 0–1');
  return v;
}

function parseVoiceVolume(value: unknown): number {
  if (value === undefined || value === null || value === '') return MOTION_DEFAULT_VOICE_VOLUME;
  const v = Number(value);
  if (!Number.isFinite(v) || v < 0 || v > MOTION_MAX_VOICE_VOLUME) {
    throw new Error(`voiceVolume must be 0–${MOTION_MAX_VOICE_VOLUME}`);
  }
  return v;
}

function parseCaptionSize(value: unknown): MotionCaptionSize {
  if (value === undefined || value === null || value === '') return 'medium';
  const size = String(value) as MotionCaptionSize;
  if (!MOTION_CAPTION_SIZES.includes(size)) {
    throw new Error(`captionSize must be one of ${MOTION_CAPTION_SIZES.join(', ')}`);
  }
  return size;
}

function parseCaptionPosition(value: unknown): MotionCaptionPosition {
  if (value === undefined || value === null || value === '') return 'bottom';
  const position = String(value) as MotionCaptionPosition;
  if (!MOTION_CAPTION_POSITIONS.includes(position)) {
    throw new Error(`captionPosition must be one of ${MOTION_CAPTION_POSITIONS.join(', ')}`);
  }
  return position;
}

function parseMusicDucking(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('musicDucking must be a boolean');
  return value;
}

function parseVoiceNormalize(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('voiceNormalize must be a boolean');
  return value;
}

export function parseVoiceSpeed(value: unknown): MotionVoiceSpeed {
  if (value === undefined || value === null || value === '') return 'normal';
  const speed = String(value) as MotionVoiceSpeed;
  if (!(speed in MOTION_VOICE_SPEEDS)) {
    throw new Error(`voiceSpeed must be one of ${Object.keys(MOTION_VOICE_SPEEDS).join(', ')}`);
  }
  return speed;
}

export function parseVoiceClarity(value: unknown): MotionVoiceClarity {
  if (value === undefined || value === null || value === '') return 'off';
  const clarity = String(value) as MotionVoiceClarity;
  if (!(clarity in MOTION_VOICE_CLARITIES)) {
    throw new Error(`voiceClarity must be one of ${Object.keys(MOTION_VOICE_CLARITIES).join(', ')}`);
  }
  return clarity;
}

function parseVoiceTrimSilence(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('voiceTrimSilence must be a boolean');
  return value;
}

export function parseVoiceCompression(value: unknown): MotionVoiceCompression {
  if (value === undefined || value === null || value === '') return 'off';
  const compression = String(value) as MotionVoiceCompression;
  if (!(compression in MOTION_VOICE_COMPRESSIONS)) {
    throw new Error(`voiceCompression must be one of ${Object.keys(MOTION_VOICE_COMPRESSIONS).join(', ')}`);
  }
  return compression;
}

export function parseVoiceDenoise(value: unknown): MotionVoiceDenoise {
  if (value === undefined || value === null || value === '') return 'off';
  const denoise = String(value) as MotionVoiceDenoise;
  if (!(denoise in MOTION_VOICE_DENOISES)) {
    throw new Error(`voiceDenoise must be one of ${Object.keys(MOTION_VOICE_DENOISES).join(', ')}`);
  }
  return denoise;
}

export function parseVoiceDeess(value: unknown): MotionVoiceDeess {
  if (value === undefined || value === null || value === '') return 'off';
  const deess = String(value) as MotionVoiceDeess;
  if (!(deess in MOTION_VOICE_DEESSES)) {
    throw new Error(`voiceDeess must be one of ${Object.keys(MOTION_VOICE_DEESSES).join(', ')}`);
  }
  return deess;
}

export function parseVoiceWarmth(value: unknown): MotionVoiceWarmth {
  if (value === undefined || value === null || value === '') return 'off';
  const warmth = String(value) as MotionVoiceWarmth;
  if (!(warmth in MOTION_VOICE_WARMTHS)) {
    throw new Error(`voiceWarmth must be one of ${Object.keys(MOTION_VOICE_WARMTHS).join(', ')}`);
  }
  return warmth;
}

export function parseVoiceBody(value: unknown): MotionVoiceBody {
  if (value === undefined || value === null || value === '') return 'off';
  const body = String(value) as MotionVoiceBody;
  if (!(body in MOTION_VOICE_BODIES)) {
    throw new Error(`voiceBody must be one of ${Object.keys(MOTION_VOICE_BODIES).join(', ')}`);
  }
  return body;
}

export function parseVoiceBrightness(value: unknown): MotionVoiceBrightness {
  if (value === undefined || value === null || value === '') return 'off';
  const brightness = String(value) as MotionVoiceBrightness;
  if (!(brightness in MOTION_VOICE_BRIGHTNESSES)) {
    throw new Error(`voiceBrightness must be one of ${Object.keys(MOTION_VOICE_BRIGHTNESSES).join(', ')}`);
  }
  return brightness;
}

export function parseVoiceSoftness(value: unknown): MotionVoiceSoftness {
  if (value === undefined || value === null || value === '') return 'off';
  const softness = String(value) as MotionVoiceSoftness;
  if (!(softness in MOTION_VOICE_SOFTNESSES)) {
    throw new Error(`voiceSoftness must be one of ${Object.keys(MOTION_VOICE_SOFTNESSES).join(', ')}`);
  }
  return softness;
}

export function parseVoiceGate(value: unknown): MotionVoiceGate {
  if (value === undefined || value === null || value === '') return 'off';
  const gate = String(value) as MotionVoiceGate;
  if (!(gate in MOTION_VOICE_GATES)) {
    throw new Error(`voiceGate must be one of ${Object.keys(MOTION_VOICE_GATES).join(', ')}`);
  }
  return gate;
}

export function parseVoiceReverb(value: unknown): MotionVoiceReverb {
  if (value === undefined || value === null || value === '') return 'off';
  const reverb = String(value) as MotionVoiceReverb;
  if (!(reverb in MOTION_VOICE_REVERBS)) {
    throw new Error(`voiceReverb must be one of ${Object.keys(MOTION_VOICE_REVERBS).join(', ')}`);
  }
  return reverb;
}

export function parseVoicePitch(value: unknown): MotionVoicePitch {
  if (value === undefined || value === null || value === '') return 'off';
  const pitch = String(value) as MotionVoicePitch;
  if (!(pitch in MOTION_VOICE_PITCHES)) {
    throw new Error(`voicePitch must be one of ${Object.keys(MOTION_VOICE_PITCHES).join(', ')}`);
  }
  return pitch;
}

export function parseVoiceDelay(value: unknown): MotionVoiceDelay {
  if (value === undefined || value === null || value === '') return 'none';
  const delay = String(value) as MotionVoiceDelay;
  if (!(delay in MOTION_VOICE_DELAYS)) {
    throw new Error(`voiceDelay must be one of ${Object.keys(MOTION_VOICE_DELAYS).join(', ')}`);
  }
  return delay;
}

export function parseMusicStart(value: unknown): MotionMusicStart {
  if (value === undefined || value === null || value === '') return 'start';
  const start = String(value) as MotionMusicStart;
  if (!(start in MOTION_MUSIC_STARTS)) {
    throw new Error(`musicStart must be one of ${Object.keys(MOTION_MUSIC_STARTS).join(', ')}`);
  }
  return start;
}

export function parseMusicSoftness(value: unknown): MotionMusicSoftness {
  if (value === undefined || value === null || value === '') return 'off';
  const softness = String(value) as MotionMusicSoftness;
  if (!(softness in MOTION_MUSIC_SOFTNESSES)) {
    throw new Error(`musicSoftness must be one of ${Object.keys(MOTION_MUSIC_SOFTNESSES).join(', ')}`);
  }
  return softness;
}

export function parseMusicBass(value: unknown): MotionMusicBass {
  if (value === undefined || value === null || value === '') return 'off';
  const bass = String(value) as MotionMusicBass;
  if (!(bass in MOTION_MUSIC_BASSES)) {
    throw new Error(`musicBass must be one of ${Object.keys(MOTION_MUSIC_BASSES).join(', ')}`);
  }
  return bass;
}

export function parseMusicMid(value: unknown): MotionMusicMid {
  if (value === undefined || value === null || value === '') return 'off';
  const mid = String(value) as MotionMusicMid;
  if (!(mid in MOTION_MUSIC_MIDS)) {
    throw new Error(`musicMid must be one of ${Object.keys(MOTION_MUSIC_MIDS).join(', ')}`);
  }
  return mid;
}

export function parseMusicBrightness(value: unknown): MotionMusicBrightness {
  if (value === undefined || value === null || value === '') return 'off';
  const brightness = String(value) as MotionMusicBrightness;
  if (!(brightness in MOTION_MUSIC_BRIGHTNESSES)) {
    throw new Error(`musicBrightness must be one of ${Object.keys(MOTION_MUSIC_BRIGHTNESSES).join(', ')}`);
  }
  return brightness;
}

export function parseMusicWarmth(value: unknown): MotionMusicWarmth {
  if (value === undefined || value === null || value === '') return 'off';
  const warmth = String(value) as MotionMusicWarmth;
  if (!(warmth in MOTION_MUSIC_WARMTHS)) {
    throw new Error(`musicWarmth must be one of ${Object.keys(MOTION_MUSIC_WARMTHS).join(', ')}`);
  }
  return warmth;
}

export function parseMusicPresence(value: unknown): MotionMusicPresence {
  if (value === undefined || value === null || value === '') return 'off';
  const presence = String(value) as MotionMusicPresence;
  if (!(presence in MOTION_MUSIC_PRESENCES)) {
    throw new Error(`musicPresence must be one of ${Object.keys(MOTION_MUSIC_PRESENCES).join(', ')}`);
  }
  return presence;
}

export function parseMusicBody(value: unknown): MotionMusicBody {
  if (value === undefined || value === null || value === '') return 'off';
  const body = String(value) as MotionMusicBody;
  if (!(body in MOTION_MUSIC_BODIES)) {
    throw new Error(`musicBody must be one of ${Object.keys(MOTION_MUSIC_BODIES).join(', ')}`);
  }
  return body;
}

export function parseMusicWidth(value: unknown): MotionMusicWidth {
  if (value === undefined || value === null || value === '') return 'off';
  const width = String(value) as MotionMusicWidth;
  if (!(width in MOTION_MUSIC_WIDTHS)) {
    throw new Error(`musicWidth must be one of ${Object.keys(MOTION_MUSIC_WIDTHS).join(', ')}`);
  }
  return width;
}

export function parseMusicFade(value: unknown): MotionMusicFade {
  if (value === undefined || value === null || value === '') return 'normal';
  const fade = String(value) as MotionMusicFade;
  if (!(fade in MOTION_MUSIC_FADES)) {
    throw new Error(`musicFade must be one of ${Object.keys(MOTION_MUSIC_FADES).join(', ')}`);
  }
  return fade;
}

export function parseMusicCompression(value: unknown): MotionMusicCompression {
  if (value === undefined || value === null || value === '') return 'off';
  const compression = String(value) as MotionMusicCompression;
  if (!(compression in MOTION_MUSIC_COMPRESSIONS)) {
    throw new Error(`musicCompression must be one of ${Object.keys(MOTION_MUSIC_COMPRESSIONS).join(', ')}`);
  }
  return compression;
}

export function parseMusicTempo(value: unknown): MotionMusicTempo {
  if (value === undefined || value === null || value === '') return 'normal';
  const tempo = String(value) as MotionMusicTempo;
  if (!(tempo in MOTION_MUSIC_TEMPOS)) {
    throw new Error(`musicTempo must be one of ${Object.keys(MOTION_MUSIC_TEMPOS).join(', ')}`);
  }
  return tempo;
}

export function parseMusicPitch(value: unknown): MotionMusicPitch {
  if (value === undefined || value === null || value === '') return 'off';
  const pitch = String(value) as MotionMusicPitch;
  if (!(pitch in MOTION_MUSIC_PITCHES)) {
    throw new Error(`musicPitch must be one of ${Object.keys(MOTION_MUSIC_PITCHES).join(', ')}`);
  }
  return pitch;
}

export function parseMusicReverb(value: unknown): MotionMusicReverb {
  if (value === undefined || value === null || value === '') return 'off';
  const reverb = String(value) as MotionMusicReverb;
  if (!(reverb in MOTION_MUSIC_REVERBS)) {
    throw new Error(`musicReverb must be one of ${Object.keys(MOTION_MUSIC_REVERBS).join(', ')}`);
  }
  return reverb;
}

export function parseMusicDuckingStrength(value: unknown): MotionMusicDuckingStrength {
  if (value === undefined || value === null || value === '') return 'normal';
  const strength = String(value) as MotionMusicDuckingStrength;
  if (!(strength in MOTION_MUSIC_DUCKING_STRENGTHS)) {
    throw new Error(`musicDuckingStrength must be one of ${Object.keys(MOTION_MUSIC_DUCKING_STRENGTHS).join(', ')}`);
  }
  return strength;
}

export function parseMusicDelay(value: unknown): MotionMusicDelay {
  if (value === undefined || value === null || value === '') return 'none';
  const delay = String(value) as MotionMusicDelay;
  if (!(delay in MOTION_MUSIC_DELAYS)) {
    throw new Error(`musicDelay must be one of ${Object.keys(MOTION_MUSIC_DELAYS).join(', ')}`);
  }
  return delay;
}

function parseMusicNormalize(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('musicNormalize must be a boolean');
  return value;
}

function parseAudioFade(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('audioFade must be a boolean');
  return value;
}

function parseSceneCounter(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('sceneCounter must be a boolean');
  return value;
}

function parseFlipHorizontal(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('flipHorizontal must be a boolean');
  return value;
}

function parseImageRotation(value: unknown): MotionImageRotation {
  if (value === undefined || value === null || value === '') return 0;
  const rotation = Number(value) as MotionImageRotation;
  if (!MOTION_IMAGE_ROTATIONS.includes(rotation)) {
    throw new Error(`imageRotation must be one of ${MOTION_IMAGE_ROTATIONS.join(', ')}`);
  }
  return rotation;
}

function parseBrandText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error('brandText must be a string');
  // Single line only: collapse whitespace so the handle never wraps
  // into a second burned line over the scene.
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > MOTION_MAX_BRAND_TEXT_CHARS) {
    throw new Error(`brandText must be at most ${MOTION_MAX_BRAND_TEXT_CHARS} characters`);
  }
  return text;
}

function parseHookText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error('hookText must be a string');
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > MOTION_MAX_HOOK_TEXT_CHARS) {
    throw new Error(`hookText must be at most ${MOTION_MAX_HOOK_TEXT_CHARS} characters`);
  }
  return text;
}

function parseCtaText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error('ctaText must be a string');
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > MOTION_MAX_CTA_TEXT_CHARS) {
    throw new Error(`ctaText must be at most ${MOTION_MAX_CTA_TEXT_CHARS} characters`);
  }
  return text;
}

function parseCaptionBoxed(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new Error('captionBoxed must be a boolean');
  return value;
}

function parseTransition(value: unknown): MotionTransition {
  if (value === undefined || value === null || value === '') return 'fade';
  const transition = String(value) as MotionTransition;
  if (!MOTION_TRANSITIONS.includes(transition)) {
    throw new Error(`transition must be one of ${MOTION_TRANSITIONS.join(', ')}`);
  }
  return transition;
}

function parseTransitionSpeed(value: unknown): MotionTransitionSpeed {
  if (value === undefined || value === null || value === '') return 'normal';
  const speed = String(value) as MotionTransitionSpeed;
  if (!(speed in MOTION_TRANSITION_SPEEDS)) {
    throw new Error(`transitionSpeed must be one of ${Object.keys(MOTION_TRANSITION_SPEEDS).join(', ')}`);
  }
  return speed;
}

function parseLogoSrc(value: unknown): string | undefined {
  if (value === undefined || String(value).trim() === '') return undefined;
  const src = String(value).trim();
  const name = uploadNameFromSrc(src);
  if (!name) throw new Error('logoSrc must be /media/uploads/<safe-name>');
  if (!IMAGE_EXTS.has(extname(name).toLowerCase())) {
    throw new Error('logoSrc must be a still image (png/jpg/webp)');
  }
  return src;
}

function parseLogoPosition(value: unknown): MotionLogoPosition {
  if (value === undefined || value === null || value === '') return 'top-right';
  const position = String(value) as MotionLogoPosition;
  if (!MOTION_LOGO_POSITIONS.includes(position)) {
    throw new Error(`logoPosition must be one of ${MOTION_LOGO_POSITIONS.join(', ')}`);
  }
  return position;
}

function parseLogoSize(value: unknown): MotionLogoSize {
  if (value === undefined || value === null || value === '') return 'medium';
  const size = String(value) as MotionLogoSize;
  if (!(size in MOTION_LOGO_SIZES)) {
    throw new Error(`logoSize must be one of ${Object.keys(MOTION_LOGO_SIZES).join(', ')}`);
  }
  return size;
}

function parseLogoOpacity(value: unknown): number {
  if (value === undefined || value === null || value === '') return 1;
  const v = Number(value);
  if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error('logoOpacity must be 0–1');
  return v;
}

function parseQuality(value: unknown): MotionQuality {
  if (value === undefined || value === null || value === '') return 'standard';
  const quality = String(value) as MotionQuality;
  if (!(quality in MOTION_QUALITIES)) {
    throw new Error(`quality must be one of ${Object.keys(MOTION_QUALITIES).join(', ')}`);
  }
  return quality;
}

function parseClipFade(value: unknown): MotionClipFade {
  if (value === undefined || value === null || value === '') return 'none';
  const fade = String(value) as MotionClipFade;
  if (!MOTION_CLIP_FADES.includes(fade)) {
    throw new Error(`clipFade must be one of ${MOTION_CLIP_FADES.join(', ')}`);
  }
  return fade;
}

function parseImageFit(value: unknown): MotionImageFit {
  if (value === undefined || value === null || value === '') return 'crop';
  const fit = String(value) as MotionImageFit;
  if (!MOTION_IMAGE_FITS.includes(fit)) {
    throw new Error(`imageFit must be one of ${MOTION_IMAGE_FITS.join(', ')}`);
  }
  return fit;
}

function parseCropFocus(value: unknown): MotionCropFocus {
  if (value === undefined || value === null || value === '') return 'center';
  const focus = String(value) as MotionCropFocus;
  if (!MOTION_CROP_FOCUSES.includes(focus)) {
    throw new Error(`cropFocus must be one of ${MOTION_CROP_FOCUSES.join(', ')}`);
  }
  return focus;
}

function parseColorGrade(value: unknown): MotionColorGrade {
  if (value === undefined || value === null || value === '') return 'none';
  const grade = String(value) as MotionColorGrade;
  if (!MOTION_COLOR_GRADES.includes(grade)) {
    throw new Error(`colorGrade must be one of ${MOTION_COLOR_GRADES.join(', ')}`);
  }
  return grade;
}

export function parseVignette(value: unknown): MotionVignette {
  if (value === undefined || value === null || value === '') return 'none';
  const vignette = String(value) as MotionVignette;
  if (!MOTION_VIGNETTES.includes(vignette)) {
    throw new Error(`vignette must be one of ${MOTION_VIGNETTES.join(', ')}`);
  }
  return vignette;
}

export function parseGrain(value: unknown): MotionGrain {
  if (value === undefined || value === null || value === '') return 'none';
  const grain = String(value) as MotionGrain;
  if (!MOTION_GRAINS.includes(grain)) {
    throw new Error(`grain must be one of ${MOTION_GRAINS.join(', ')}`);
  }
  return grain;
}

export function parseImageTone(value: unknown): MotionImageTone {
  if (value === undefined || value === null || value === '') return 'none';
  const tone = String(value) as MotionImageTone;
  if (!MOTION_IMAGE_TONES.includes(tone)) {
    throw new Error(`imageTone must be one of ${MOTION_IMAGE_TONES.join(', ')}`);
  }
  return tone;
}

export function parseImageSharpness(value: unknown): MotionImageSharpness {
  if (value === undefined || value === null || value === '') return 'none';
  const sharpness = String(value) as MotionImageSharpness;
  if (!MOTION_IMAGE_SHARPNESSES.includes(sharpness)) {
    throw new Error(`imageSharpness must be one of ${MOTION_IMAGE_SHARPNESSES.join(', ')}`);
  }
  return sharpness;
}

export function parseImageDenoise(value: unknown): MotionImageDenoise {
  if (value === undefined || value === null || value === '') return 'none';
  const denoise = String(value) as MotionImageDenoise;
  if (!MOTION_IMAGE_DENOISES.includes(denoise)) {
    throw new Error(`imageDenoise must be one of ${MOTION_IMAGE_DENOISES.join(', ')}`);
  }
  return denoise;
}

export function parseProgressBar(value: unknown): MotionProgressBar {
  if (value === undefined || value === null || value === '') return 'none';
  const bar = String(value) as MotionProgressBar;
  if (!MOTION_PROGRESS_BARS.includes(bar)) {
    throw new Error(`progressBar must be one of ${MOTION_PROGRESS_BARS.join(', ')}`);
  }
  return bar;
}

export function parseProgressBarColor(value: unknown): MotionProgressBarColor {
  if (value === undefined || value === null || value === '') return 'orange';
  const color = String(value) as MotionProgressBarColor;
  if (!MOTION_PROGRESS_BAR_COLORS.includes(color)) {
    throw new Error(`progressBarColor must be one of ${MOTION_PROGRESS_BAR_COLORS.join(', ')}`);
  }
  return color;
}

export function parseFrameBorder(value: unknown): MotionFrameBorder {
  if (value === undefined || value === null || value === '') return 'none';
  const border = String(value) as MotionFrameBorder;
  if (!MOTION_FRAME_BORDERS.includes(border)) {
    throw new Error(`frameBorder must be one of ${MOTION_FRAME_BORDERS.join(', ')}`);
  }
  return border;
}

export function parseMotionIntensity(value: unknown): MotionIntensity {
  if (value === undefined || value === null || value === '') return 'normal';
  const intensity = String(value) as MotionIntensity;
  if (!(intensity in MOTION_INTENSITIES)) {
    throw new Error(`motionIntensity must be one of ${Object.keys(MOTION_INTENSITIES).join(', ')}`);
  }
  return intensity;
}

export function parseMotionFrameRate(value: unknown): MotionFrameRate {
  if (value === undefined || value === null || value === '') return MOTION_FPS;
  const fps = Number(value) as MotionFrameRate;
  if (!MOTION_FRAME_RATES.includes(fps)) {
    throw new Error(`frameRate must be one of ${MOTION_FRAME_RATES.join(', ')}`);
  }
  return fps;
}

function parseCaptionColor(value: unknown): MotionCaptionColor {
  if (value === undefined || value === null || value === '') return 'white';
  const color = String(value) as MotionCaptionColor;
  if (!MOTION_CAPTION_COLORS.includes(color)) {
    throw new Error(`captionColor must be one of ${MOTION_CAPTION_COLORS.join(', ')}`);
  }
  return color;
}

export function parseCaptionOutline(value: unknown): MotionCaptionOutline {
  if (value === undefined || value === null || value === '') return 'normal';
  const outline = String(value) as MotionCaptionOutline;
  if (!MOTION_CAPTION_OUTLINES.includes(outline)) {
    throw new Error(`captionOutline must be one of ${MOTION_CAPTION_OUTLINES.join(', ')}`);
  }
  return outline;
}

export function parseCaptionShadow(value: unknown): MotionCaptionShadow {
  if (value === undefined || value === null || value === '') return 'none';
  const shadow = String(value) as MotionCaptionShadow;
  if (!MOTION_CAPTION_SHADOWS.includes(shadow)) {
    throw new Error(`captionShadow must be one of ${MOTION_CAPTION_SHADOWS.join(', ')}`);
  }
  return shadow;
}

export function parseCaptionLift(value: unknown): MotionCaptionLift {
  if (value === undefined || value === null || value === '') return 'normal';
  const lift = String(value) as MotionCaptionLift;
  if (!MOTION_CAPTION_LIFTS.includes(lift)) {
    throw new Error(`captionLift must be one of ${MOTION_CAPTION_LIFTS.join(', ')}`);
  }
  return lift;
}

export function parseCaptionWidth(value: unknown): MotionCaptionWidth {
  if (value === undefined || value === null || value === '') return 'normal';
  const width = String(value) as MotionCaptionWidth;
  if (!MOTION_CAPTION_WIDTHS.includes(width)) {
    throw new Error(`captionWidth must be one of ${MOTION_CAPTION_WIDTHS.join(', ')}`);
  }
  return width;
}

export function parseCaptionAlign(value: unknown): MotionCaptionAlign {
  if (value === undefined || value === null || value === '') return 'center';
  const align = String(value) as MotionCaptionAlign;
  if (!MOTION_CAPTION_ALIGNS.includes(align)) {
    throw new Error(`captionAlign must be one of ${MOTION_CAPTION_ALIGNS.join(', ')}`);
  }
  return align;
}

export function parseCaptionBoxOpacity(value: unknown): MotionCaptionBoxOpacity {
  if (value === undefined || value === null || value === '') return 'solid';
  const opacity = String(value) as MotionCaptionBoxOpacity;
  if (!MOTION_CAPTION_BOX_OPACITIES.includes(opacity)) {
    throw new Error(`captionBoxOpacity must be one of ${MOTION_CAPTION_BOX_OPACITIES.join(', ')}`);
  }
  return opacity;
}

/** Validate + normalize an untrusted request body; throws with a user message. */
export function parseMotionVideoRequest(body: unknown): MotionVideoRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const motion = parseMotion(b.motion, 'zoom-in');
  const durationSeconds = parseDuration(b.durationSeconds, 5);
  let scenes: MotionSceneRequest[];
  if (Array.isArray(b.scenes)) {
    if (b.scenes.length === 0) throw new Error('scenes must not be empty');
    if (b.scenes.length > MOTION_MAX_SCENES) {
      throw new Error(`scenes must be at most ${MOTION_MAX_SCENES}`);
    }
    scenes = b.scenes.map((raw) => {
      const s = (raw ?? {}) as Record<string, unknown>;
      const caption = parseCaption(s.caption);
      return {
        src: parseSceneSrc(s.src), motion: parseMotion(s.motion, motion),
        durationSeconds: parseDuration(s.durationSeconds, durationSeconds),
        ...(caption ? { caption } : {}),
      };
    });
  } else {
    const caption = parseCaption(b.caption);
    scenes = [{ src: parseSceneSrc(b.src), motion, durationSeconds, ...(caption ? { caption } : {}) }];
  }
  const audioSrc = parseAudioSrc(b.audioSrc, 'audioSrc');
  const musicSrc = parseAudioSrc(b.musicSrc, 'musicSrc');
  const musicVolume = parseMusicVolume(b.musicVolume);
  const voiceVolume = parseVoiceVolume(b.voiceVolume);
  const transitionSpeed = parseTransitionSpeed(b.transitionSpeed);
  const totalSeconds = motionTotalSeconds(
    scenes.map((sc) => sc.durationSeconds), MOTION_TRANSITION_SPEEDS[transitionSpeed]);
  if (totalSeconds > MOTION_MAX_TOTAL_SECONDS) {
    throw new Error(`whole clip must be at most ${MOTION_MAX_TOTAL_SECONDS} seconds`);
  }
  const ratio = String(b.ratio ?? '9:16') as MotionRatio;
  if (!(ratio in MOTION_RATIOS)) throw new Error(`ratio must be one of ${Object.keys(MOTION_RATIOS).join(', ')}`);
  return {
    src: scenes[0].src, scenes, audioSrc, musicSrc, musicVolume, voiceVolume,
    musicDucking: parseMusicDucking(b.musicDucking),
    voiceNormalize: parseVoiceNormalize(b.voiceNormalize),
    voiceSpeed: parseVoiceSpeed(b.voiceSpeed),
    voiceClarity: parseVoiceClarity(b.voiceClarity),
    voiceTrimSilence: parseVoiceTrimSilence(b.voiceTrimSilence),
    voiceCompression: parseVoiceCompression(b.voiceCompression),
    voiceDenoise: parseVoiceDenoise(b.voiceDenoise),
    voiceDeess: parseVoiceDeess(b.voiceDeess),
    voiceWarmth: parseVoiceWarmth(b.voiceWarmth),
    voiceBody: parseVoiceBody(b.voiceBody),
    voiceBrightness: parseVoiceBrightness(b.voiceBrightness),
    voiceSoftness: parseVoiceSoftness(b.voiceSoftness),
    voiceGate: parseVoiceGate(b.voiceGate),
    voiceReverb: parseVoiceReverb(b.voiceReverb),
    voicePitch: parseVoicePitch(b.voicePitch),
    voiceDelay: parseVoiceDelay(b.voiceDelay),
    musicStart: parseMusicStart(b.musicStart),
    musicSoftness: parseMusicSoftness(b.musicSoftness),
    musicBass: parseMusicBass(b.musicBass),
    musicMid: parseMusicMid(b.musicMid),
    musicBrightness: parseMusicBrightness(b.musicBrightness),
    musicWarmth: parseMusicWarmth(b.musicWarmth),
    musicPresence: parseMusicPresence(b.musicPresence),
    musicBody: parseMusicBody(b.musicBody),
    musicWidth: parseMusicWidth(b.musicWidth),
    musicFade: parseMusicFade(b.musicFade),
    musicNormalize: parseMusicNormalize(b.musicNormalize),
    musicCompression: parseMusicCompression(b.musicCompression),
    musicTempo: parseMusicTempo(b.musicTempo),
    musicPitch: parseMusicPitch(b.musicPitch),
    musicReverb: parseMusicReverb(b.musicReverb),
    musicDelay: parseMusicDelay(b.musicDelay),
    musicDuckingStrength: parseMusicDuckingStrength(b.musicDuckingStrength),
    audioFade: parseAudioFade(b.audioFade),
    durationSeconds, motion, ratio, quality: parseQuality(b.quality),
    captionSize: parseCaptionSize(b.captionSize),
    captionPosition: parseCaptionPosition(b.captionPosition),
    captionBoxed: parseCaptionBoxed(b.captionBoxed),
    captionColor: parseCaptionColor(b.captionColor),
    captionOutline: parseCaptionOutline(b.captionOutline),
    captionShadow: parseCaptionShadow(b.captionShadow),
    captionBoxOpacity: parseCaptionBoxOpacity(b.captionBoxOpacity),
    captionLift: parseCaptionLift(b.captionLift),
    captionWidth: parseCaptionWidth(b.captionWidth),
    captionAlign: parseCaptionAlign(b.captionAlign),
    transition: parseTransition(b.transition),
    transitionSpeed,
    logoSrc: parseLogoSrc(b.logoSrc),
    logoPosition: parseLogoPosition(b.logoPosition),
    logoSize: parseLogoSize(b.logoSize),
    logoOpacity: parseLogoOpacity(b.logoOpacity),
    clipFade: parseClipFade(b.clipFade),
    imageFit: parseImageFit(b.imageFit),
    cropFocus: parseCropFocus(b.cropFocus),
    motionIntensity: parseMotionIntensity(b.motionIntensity),
    frameRate: parseMotionFrameRate(b.frameRate),
    colorGrade: parseColorGrade(b.colorGrade),
    vignette: parseVignette(b.vignette),
    grain: parseGrain(b.grain),
    imageTone: parseImageTone(b.imageTone),
    imageSharpness: parseImageSharpness(b.imageSharpness),
    imageDenoise: parseImageDenoise(b.imageDenoise),
    progressBar: parseProgressBar(b.progressBar),
    progressBarColor: parseProgressBarColor(b.progressBarColor),
    frameBorder: parseFrameBorder(b.frameBorder),
    flipHorizontal: parseFlipHorizontal(b.flipHorizontal),
    imageRotation: parseImageRotation(b.imageRotation),
    sceneCounter: parseSceneCounter(b.sceneCounter),
    brandText: parseBrandText(b.brandText),
    hookText: parseHookText(b.hookText),
    ctaText: parseCtaText(b.ctaText),
    totalSeconds,
  };
}

function uploadNameFromSrc(src: string): string | null {
  let clean: string;
  try {
    clean = decodeURIComponent((src.split('?')[0] ?? '').trim());
  } catch {
    return null;
  }
  const m = clean.match(/^\/media\/uploads\/([^/]+)$/);
  if (!m) return null;
  return isSafeUploadName(m[1]) ? m[1] : null;
}

/**
 * ffmpeg filter: cover-crop the still to 2x the output (headroom so zoompan
 * stays smooth), then animate zoom/pan over exactly duration*fps frames.
 */
export function motionFilter(
  motion: MotionKind, ratio: MotionRatio, durationSeconds: number,
  quality: MotionQuality = 'standard',
  imageFit: MotionImageFit = 'crop',
  /** Scene index, only to keep blur split labels unique per scene. */
  sceneIndex = 0,
  /** Camera-move strength (default normal, the original move). */
  motionIntensity: MotionIntensity = 'normal',
  /** Output frame rate (default 30, the original). */
  frameRate: MotionFrameRate = MOTION_FPS,
  /** Cover-crop focal point (default center, the original crop). */
  cropFocus: MotionCropFocus = 'center',
  /** Colour-grade preset (default none, original colours). */
  colorGrade: MotionColorGrade = 'none',
  /** Edge-darkening vignette (default none, flat frame). */
  vignette: MotionVignette = 'none',
  /** Film grain (default none, clean frame). */
  grain: MotionGrain = 'none',
  /** Mirror the still before fitting (default false, original). */
  flipHorizontal = false,
  /** Clockwise rotation before fitting (default 0, as shot). */
  imageRotation: MotionImageRotation = 0,
  /** Brightness/contrast fix (default none, as shot). */
  imageTone: MotionImageTone = 'none',
  /** Sharpening for soft stills (default none, as shot). */
  imageSharpness: MotionImageSharpness = 'none',
  /** Denoising for noisy stills (default none, as shot). */
  imageDenoise: MotionImageDenoise = 'none',
): string {
  const { width, height } = motionDimensions(ratio, quality);
  const frames = Math.max(1, Math.round(durationSeconds * frameRate));
  const intensity = MOTION_INTENSITIES[motionIntensity];
  const zoomStep = (intensity.zoom / frames).toFixed(6);
  const panStep = (intensity.panTravel / frames).toFixed(6);
  const zoomEnd = 1 + intensity.zoom;
  const centerX = 'iw/2-(iw/zoom/2)';
  const centerY = 'ih/2-(ih/zoom/2)';
  const zp = {
    'zoom-in': `z='min(1+${zoomStep}*on,${zoomEnd})':x='${centerX}':y='${centerY}'`,
    'zoom-out': `z='max(${zoomEnd}-${zoomStep}*on,1)':x='${centerX}':y='${centerY}'`,
    'pan-left': `z='${intensity.panZoom}':x='(iw-iw/zoom)*(0.5+${panStep}*on)':y='${centerY}'`,
    'pan-right': `z='${intensity.panZoom}':x='(iw-iw/zoom)*(0.5-${panStep}*on)':y='${centerY}'`,
    'pan-up': `z='${intensity.panZoom}':x='${centerX}':y='(ih-ih/zoom)*(0.5+${panStep}*on)'`,
    'pan-down': `z='${intensity.panZoom}':x='${centerX}':y='(ih-ih/zoom)*(0.5-${panStep}*on)'`,
    static: `z='1':x='${centerX}':y='${centerY}'`,
  }[motion];
  const zoompan = `zoompan=${zp}:d=${frames}:s=${width}x${height}:fps=${frameRate}`;
  // Grade last in the scene chain (after the camera move, before the
  // format conversion); none adds nothing, keeping the original filter.
  const grade = MOTION_COLOR_GRADE_FILTERS[colorGrade];
  const vig = MOTION_VIGNETTE_FILTERS[vignette];
  const grn = MOTION_GRAIN_FILTERS[grain];
  const tone = MOTION_IMAGE_TONE_FILTERS[imageTone];
  const sharp = MOTION_IMAGE_SHARPNESS_FILTERS[imageSharpness];
  const gradeChain = [tone, sharp, grade, vig, grn].filter(Boolean).map((f) => `${f},`).join('');
  // Rotate then flip the source still first, so crop focus and pan
  // directions act on the upright image the user sees; denoise the
  // upright still next, before fitting and the camera move, so it
  // cleans the source once instead of every output frame.
  // Captions/logo are burned later and stay readable. All off adds
  // nothing (original filter byte for byte).
  const flip = [MOTION_IMAGE_ROTATION_FILTERS[imageRotation],
    flipHorizontal ? 'hflip' : '',
    MOTION_IMAGE_DENOISE_FILTERS[imageDenoise]]
    .filter(Boolean).map((f) => `${f},`).join('');
  if (imageFit === 'blur') {
    // Whole image (contain) centred over a blurred, slightly darkened
    // cover copy of itself — the classic shorts look for a still whose
    // aspect differs from the frame. Camera move then runs on the
    // composed 2x frame, same as crop.
    const i = sceneIndex;
    return [
      `${flip}split=2[fitbg${i}][fitfg${i}]`,
      `[fitbg${i}]scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,`
        + `crop=${width * 2}:${height * 2},gblur=sigma=40,eq=brightness=-0.08[fitblur${i}]`,
      `[fitfg${i}]scale=${width * 2}:${height * 2}:force_original_aspect_ratio=decrease[fitimg${i}]`,
      `[fitblur${i}][fitimg${i}]overlay=(W-w)/2:(H-h)/2,${zoompan},${gradeChain}format=yuv420p`,
    ].join(';');
  }
  if (imageFit === 'bars') {
    return [
      `${flip}scale=${width * 2}:${height * 2}:force_original_aspect_ratio=decrease`,
      `pad=${width * 2}:${height * 2}:(ow-iw)/2:(oh-ih)/2:color=black`,
      zoompan,
      `${gradeChain}format=yuv420p`,
    ].join(',');
  }
  // Focal point shifts the cover-crop window so e.g. a face at the top
  // of a wide still survives a portrait crop; center keeps the
  // original bare crop filter byte for byte.
  const cropXY = {
    center: '',
    top: ':(iw-ow)/2:0',
    bottom: ':(iw-ow)/2:ih-oh',
    left: ':0:(ih-oh)/2',
    right: ':iw-ow:(ih-oh)/2',
  }[cropFocus];
  return [
    `${flip}scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}${cropXY}`,
    zoompan,
    `${gradeChain}format=yuv420p`,
  ].join(',');
}

/**
 * filter_complex for a scene sequence: each still becomes a camera-move
 * segment of exactly perSceneSeconds, segments join with crossfades, and an
 * optional audio input (index = scene count) is padded/trimmed to the clip.
 */
export function motionSequenceFilter(args: {
  scenes: { motion: MotionKind; durationSeconds: number }[];
  ratio: MotionRatio;
  /** Output resolution (default standard). */
  quality?: MotionQuality;
  hasAudio: boolean;
  /** Background music input follows the voice input (or scenes if no voice). */
  hasMusic?: boolean;
  musicVolume?: number;
  /** Voice gain 0–1.5 (default 1). */
  voiceVolume?: number;
  /** Duck music under the voice (sidechain); needs both tracks. */
  musicDucking?: boolean;
  /** Even out voice loudness (loudnorm) before the gain. */
  voiceNormalize?: boolean;
  /** Voice playback speed preset (default normal, as recorded). */
  voiceSpeed?: MotionVoiceSpeed;
  /** Voice clarity preset (default off, as recorded). */
  voiceClarity?: MotionVoiceClarity;
  /** Trim silence off both ends of the voice (default false). */
  voiceTrimSilence?: boolean;
  /** Voice compression preset (default off, as recorded). */
  voiceCompression?: MotionVoiceCompression;
  /** Voice denoise preset (default off, as recorded). */
  voiceDenoise?: MotionVoiceDenoise;
  /** Voice de-ess preset (default off, as recorded). */
  voiceDeess?: MotionVoiceDeess;
  /** Voice warmth preset (default off, as recorded). */
  voiceWarmth?: MotionVoiceWarmth;
  voiceBody?: MotionVoiceBody;
  voiceBrightness?: MotionVoiceBrightness;
  voiceSoftness?: MotionVoiceSoftness;
  /** Voice noise-gate preset (default off, as recorded). */
  voiceGate?: MotionVoiceGate;
  /** Voice reverb preset (default off, as recorded). */
  voiceReverb?: MotionVoiceReverb;
  /** Voice pitch preset (default off, as recorded). */
  voicePitch?: MotionVoicePitch;
  /** Voice start delay preset (default none, starts with the clip). */
  voiceDelay?: MotionVoiceDelay;
  /** Music start preset (default start, from the track beginning). */
  musicStart?: MotionMusicStart;
  /** Music softness preset (default off, as recorded). */
  musicSoftness?: MotionMusicSoftness;
  /** Music bass-cut preset (default off, as recorded). */
  musicBass?: MotionMusicBass;
  /** Music voice-space (mid dip) preset (default off, as recorded). */
  musicMid?: MotionMusicMid;
  musicBrightness?: MotionMusicBrightness;
  musicWarmth?: MotionMusicWarmth;
  musicPresence?: MotionMusicPresence;
  musicBody?: MotionMusicBody;
  /** Music stereo-width preset (default off, as recorded). */
  musicWidth?: MotionMusicWidth;
  /** Music fade preset (default normal, the original 1s fade). */
  musicFade?: MotionMusicFade;
  /** Even out music loudness (loudnorm) before the gain. */
  musicNormalize?: boolean;
  /** Music compression preset (off = as recorded). */
  musicCompression?: MotionMusicCompression;
  /** Music tempo preset (normal = as recorded). */
  musicTempo?: MotionMusicTempo;
  /** Music pitch preset (off = as recorded). */
  musicPitch?: MotionMusicPitch;
  musicReverb?: MotionMusicReverb;
  musicDelay?: MotionMusicDelay;
  musicDuckingStrength?: MotionMusicDuckingStrength;
  /** Fade the finished mix (voice and/or music) in/out at the clip edges. */
  audioFade?: boolean;
  /** ASS file (relative to ffmpeg cwd) burned onto the joined video. */
  captionsFile?: string;
  /** Scene-join look (default fade). */
  transition?: MotionTransition;
  /** Join overlap speed (default normal = 0.5s). */
  transitionSpeed?: MotionTransitionSpeed;
  /** Brand logo input follows scenes/voice/music; overlaid last. */
  hasLogo?: boolean;
  logoPosition?: MotionLogoPosition;
  logoSize?: MotionLogoSize;
  logoOpacity?: number;
  /** Whole-clip fade in/out applied last, over captions and logo. */
  clipFade?: MotionClipFade;
  /** Still fitting when its aspect differs from the frame (default crop). */
  imageFit?: MotionImageFit;
  /** Cover-crop focal point (default center). */
  cropFocus?: MotionCropFocus;
  /** Camera-move strength for all scenes (default normal). */
  motionIntensity?: MotionIntensity;
  /** Output frame rate (default 30, the original). */
  frameRate?: MotionFrameRate;
  /** Colour-grade preset for the stills (default none). */
  colorGrade?: MotionColorGrade;
  /** Edge-darkening vignette for the stills (default none). */
  vignette?: MotionVignette;
  /** Film grain for the stills (default none). */
  grain?: MotionGrain;
  /** Playback progress bar over captions/logo (default none). */
  progressBar?: MotionProgressBar;
  /** Progress-bar colour (default orange, the original bar). */
  progressBarColor?: MotionProgressBarColor;
  /** Brand frame border over captions/logo/progress (default none). */
  frameBorder?: MotionFrameBorder;
  /** Mirror the stills horizontally (default false). */
  flipHorizontal?: boolean;
  /** Clockwise rotation for sideways stills (default 0). */
  imageRotation?: MotionImageRotation;
  /** Brightness/contrast fix for the stills (default none). */
  imageTone?: MotionImageTone;
  /** Sharpening for soft stills (default none). */
  imageSharpness?: MotionImageSharpness;
  /** Denoising for noisy stills (default none). */
  imageDenoise?: MotionImageDenoise;
}): string {
  const frameRate = args.frameRate ?? MOTION_FPS;
  const parts = args.scenes.map((scene, i) => {
    const frames = Math.max(1, Math.round(scene.durationSeconds * frameRate));
    return `[${i}:v]${motionFilter(scene.motion, args.ratio, scene.durationSeconds, args.quality, args.imageFit, i, args.motionIntensity, frameRate, args.cropFocus, args.colorGrade, args.vignette, args.grain, args.flipHorizontal, args.imageRotation, args.imageTone, args.imageSharpness, args.imageDenoise)}`
      + `,trim=end_frame=${frames},setpts=N/(${frameRate}*TB),settb=AVTB,fps=${frameRate}[v${i}]`;
  });
  const overlap = MOTION_TRANSITION_SPEEDS[args.transitionSpeed ?? 'normal'];
  const starts = motionSceneStarts(args.scenes.map((sc) => sc.durationSeconds), overlap);
  let current = 'v0';
  for (let i = 1; i < args.scenes.length; i++) {
    const out = i === args.scenes.length - 1 ? 'vout' : `vx${i}`;
    parts.push(`[${current}][v${i}]xfade=transition=${args.transition ?? 'fade'}:duration=${overlap}:offset=${starts[i].toFixed(3)}[${out}]`);
    current = out;
  }
  if (args.scenes.length === 1) parts.push('[v0]null[vout]');
  let videoLabel = 'vout';
  if (args.captionsFile) {
    parts.push(`[vout]ass=filename='${args.captionsFile}'[vcap]`);
    videoLabel = 'vcap';
  }
  if (args.hasLogo) {
    // Logo input is last (after scenes, voice, music). Scale to a
    // fraction of frame width keeping its aspect, apply opacity to its
    // alpha (PNG transparency survives), overlay in the chosen corner
    // above the captions.
    const { width } = motionDimensions(args.ratio, args.quality);
    const logoIdx = args.scenes.length + (args.hasAudio ? 1 : 0) + (args.hasMusic ? 1 : 0);
    const logoWidth = Math.round(width * MOTION_LOGO_SIZES[args.logoSize ?? 'medium']);
    const margin = Math.round(width * MOTION_LOGO_MARGIN);
    const opacity = (args.logoOpacity ?? 1).toFixed(3);
    const xy = {
      'top-right': `W-w-${margin}:${margin}`,
      'top-left': `${margin}:${margin}`,
      'bottom-right': `W-w-${margin}:H-h-${margin}`,
      'bottom-left': `${margin}:H-h-${margin}`,
    }[args.logoPosition ?? 'top-right'];
    parts.push(`[${logoIdx}:v]scale=${logoWidth}:-2,format=rgba,colorchannelmixer=aa=${opacity}[logo]`);
    parts.push(`[${videoLabel}][logo]overlay=${xy}[vlogo]`);
    videoLabel = 'vlogo';
  }
  const clipTotal = motionTotalSeconds(args.scenes.map((sc) => sc.durationSeconds), overlap);
  if (args.progressBar && args.progressBar !== 'none') {
    // A full-width coloured strip slides in from the left so its right
    // edge tracks clip time (drawbox w has no per-frame t; overlay x
    // does). Over captions/logo, under the whole-clip fade below.
    const { width, height } = motionDimensions(args.ratio, args.quality);
    const barHeight = Math.max(6, Math.round(height * 0.008));
    parts.push(`color=c=${MOTION_PROGRESS_BAR_COLOR_HEX[args.progressBarColor ?? 'orange']}:s=${width}x${barHeight}:r=${frameRate}:d=${clipTotal.toFixed(3)}[progbar]`);
    parts.push(`[${videoLabel}][progbar]overlay=x='-W+W*t/${clipTotal.toFixed(3)}':y=${args.progressBar === 'top' ? '0' : 'H-h'}[vprog]`);
    videoLabel = 'vprog';
  }
  if (args.frameBorder && args.frameBorder !== 'none') {
    // Solid brand frame around the finished clip: thickness scales
    // with frame width so 720 and 1080 look the same. Over captions,
    // logo and the progress bar, under the whole-clip fade below.
    const { width } = motionDimensions(args.ratio, args.quality);
    const thickness = Math.max(6, Math.round(width * 0.015));
    parts.push(`[${videoLabel}]drawbox=x=0:y=0:w=iw:h=ih:color=${MOTION_FRAME_BORDER_COLORS[args.frameBorder]}:t=${thickness}[vborder]`);
    videoLabel = 'vborder';
  }
  if (args.clipFade && args.clipFade !== 'none') {
    // Fade the finished frame (captions + logo included) in from and out
    // to black/white; capped at half the clip so a 1s clip never overlaps.
    const d = Math.min(MOTION_CLIP_FADE_SECONDS, clipTotal / 2);
    const outAt = Math.max(0, clipTotal - d);
    parts.push(`[${videoLabel}]fade=t=in:st=0:d=${d.toFixed(3)}:color=${args.clipFade},`
      + `fade=t=out:st=${outAt.toFixed(3)}:d=${d.toFixed(3)}:color=${args.clipFade}[vfade]`);
  }
  const total = motionTotalSeconds(args.scenes.map((sc) => sc.durationSeconds), overlap);
  const voiceIdx = args.scenes.length;
  const musicIdx = voiceIdx + (args.hasAudio ? 1 : 0);
  const voiceVol = (args.voiceVolume ?? MOTION_DEFAULT_VOICE_VOLUME).toFixed(3);
  // Optional loudness evening: single-pass loudnorm to -16 LUFS before
  // padding/trimming (silence padding must not drag the measurement),
  // so quiet and loud TTS takes land at the same level; the manual
  // voice gain still applies after it.
  const normalize = args.voiceNormalize
    ? 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100,' : '';
  // Optional playback speed (atempo keeps pitch): runs before loudnorm
  // and padding so the sped-up voice is what gets evened and fitted;
  // normal adds nothing, byte-identical to the original chain.
  // Optional clarity cleanup (rumble cut + presence lift, strong adds
  // denoise): first on the voice chain so speed/loudnorm work on the
  // cleaned voice; off adds nothing, byte-identical to the original.
  const clarity = MOTION_VOICE_CLARITIES[args.voiceClarity ?? 'off'];
  // Optional denoise: first on the voice chain, before clarity, so
  // every later stage (trim threshold, compression, loudnorm) reacts
  // to speech instead of fan/room noise; off adds nothing,
  // byte-identical to the original chain.
  const denoise = MOTION_VOICE_DENOISES[args.voiceDenoise ?? 'off'];
  // Optional de-ess: after clarity (tames sibilance the presence
  // lift raised), before trim/compression so makeup gain does not
  // raise the ess again; off adds nothing, byte-identical to the
  // original chain.
  const deess = MOTION_VOICE_DEESSES[args.voiceDeess ?? 'off'];
  // Optional warmth (bass shelf): after de-ess, before
  // trim/compression so the limiter catches low-end peaks; off
  // adds nothing, byte-identical to the original chain.
  const warmth = MOTION_VOICE_WARMTHS[args.voiceWarmth ?? 'off'];
  // Optional body lift (peaking EQ at 400Hz): after warmth,
  // before gate/trim/compression so the fuller voice is what
  // gets gated and levelled; off adds nothing, byte-identical
  // to the original chain.
  const body = MOTION_VOICE_BODIES[args.voiceBody ?? 'off'];
  // Optional brightness lift (treble shelf at 8kHz): after body,
  // before gate/trim/compression so the brighter voice is what
  // gets gated and levelled; off adds nothing, byte-identical
  // to the original chain.
  const brightness = MOTION_VOICE_BRIGHTNESSES[args.voiceBrightness ?? 'off'];
  // Optional softness (lowpass): after brightness so it can tame an
  // over-bright lift, before gate/trim/compression; off adds
  // nothing, byte-identical to the original chain.
  const softCutoff = MOTION_VOICE_SOFTNESSES[args.voiceSoftness ?? 'off'];
  const softness = softCutoff === 0 ? '' : `lowpass=f=${softCutoff},`;
  // Optional noise gate: after warmth, before trim/compression so
  // the silence trim sees gated pauses and makeup gain does not
  // raise the room noise back; off adds nothing, byte-identical
  // to the original chain.
  const gate = MOTION_VOICE_GATES[args.voiceGate ?? 'off'];
  // Optional reverb (multi-tap aecho): after gate/trim/compression
  // so pause noise is not smeared and the tail survives the trim,
  // before speed/loudnorm; off adds nothing, byte-identical to the
  // original chain.
  const reverb = MOTION_VOICE_REVERBS[args.voiceReverb ?? 'off'];
  // Optional pitch shift (asetrate+atempo inverse): after reverb,
  // before speed/loudnorm so pacing/loudness see the shifted voice
  // and total length is unchanged; off adds nothing, byte-identical
  // to the original chain.
  const pitch = MOTION_VOICE_PITCHES[args.voicePitch ?? 'off'];
  // Optional silence trim: after clarity (cleaned audio fools the
  // threshold less), before speed/loudnorm so the trimmed voice is
  // what gets paced, evened and fitted; off adds nothing,
  // byte-identical to the original chain. An all-silence take trims
  // to empty and the apad below still fills the clip, never a hang.
  const trimSilence = args.voiceTrimSilence ? MOTION_VOICE_TRIM_SILENCE_FILTER : '';
  // Optional compression: after clarity/trim so it reacts to the
  // cleaned speech, before speed/loudnorm so the evened voice is
  // what gets paced and levelled; off adds nothing, byte-identical
  // to the original chain.
  const compression = MOTION_VOICE_COMPRESSIONS[args.voiceCompression ?? 'off'];
  const tempo = MOTION_VOICE_SPEEDS[args.voiceSpeed ?? 'normal'];
  const speed = tempo === 1 ? '' : `atempo=${tempo.toFixed(3)},`;
  // Optional start delay (adelay): after speed/loudnorm so silence
  // never skews the loudness measurement, before padding/trimming so
  // the delayed voice is what gets fitted to the clip (its tail may
  // trim); none adds nothing, byte-identical to the original chain.
  const delaySeconds = MOTION_VOICE_DELAYS[args.voiceDelay ?? 'none'];
  const delay = delaySeconds === 0 ? '' : `adelay=${Math.round(delaySeconds * 1000)}:all=1,`;
  const voiceBase = `[${voiceIdx}:a]aresample=44100,${denoise}${clarity}${deess}${warmth}${body}${brightness}${softness}${gate}${trimSilence}${compression}${reverb}${pitch}${speed}${normalize}${delay}apad,atrim=0:${total.toFixed(3)},asetpts=N/SR/TB,volume=${voiceVol}`;
  // Optional whole-mix fade: applied last so voice (and the music bed
  // under it) eases in/out with the clip instead of cutting hard;
  // capped at half the clip so a 1s clip never overlaps itself.
  const audioFadeD = Math.min(MOTION_AUDIO_FADE_SECONDS, total / 2);
  const audioFadeChain = args.audioFade
    ? `,afade=t=in:st=0:d=${audioFadeD.toFixed(3)},afade=t=out:st=${Math.max(0, total - audioFadeD).toFixed(3)}:d=${audioFadeD.toFixed(3)}`
    : '';
  if (args.hasAudio && !args.hasMusic) {
    parts.push(`${voiceBase}${audioFadeChain}[aout]`);
  }
  if (args.hasMusic) {
    // Music input is fed with -stream_loop -1, so it never runs out:
    // trim to the clip, apply gain, fade in/out so it never cuts hard.
    // A skipped intro instead arrives un-looped: trim the intro off,
    // aloop the remainder (the loop never replays the intro), and apad
    // so skipping past the track end yields silence, never a hang.
    const vol = (args.musicVolume ?? MOTION_DEFAULT_MUSIC_VOLUME).toFixed(3);
    // Optional fade length: normal reproduces the original fixed 1s
    // fade byte-for-byte, none omits the afade pair entirely, and the
    // length caps at half the clip so in/out never overlap.
    const musicDelaySeconds = MOTION_MUSIC_DELAYS[args.musicDelay ?? 'none'];
    // Fade length caps at half of what is left after the delay, and
    // the fade-in starts at the delayed entry; with no delay this
    // is exactly the original fade pair, byte for byte.
    const fade = Math.min(
      MOTION_MUSIC_FADES[args.musicFade ?? 'normal'],
      Math.max(0, total - musicDelaySeconds) / 2);
    const fadeChain = fade === 0 ? ''
      : `,afade=t=in:st=${musicDelaySeconds === 0 ? '0' : musicDelaySeconds.toFixed(3)}:d=${fade.toFixed(3)},afade=t=out:st=${Math.max(0, total - fade).toFixed(3)}:d=${fade.toFixed(3)}`;
    const skipSeconds = MOTION_MUSIC_STARTS[args.musicStart ?? 'start'];
    // Optional softness (lowpass): after the trim/loop head, before
    // gain/fades, so the dulled bed is what gets levelled, ducked and
    // mixed under the voice; off adds nothing, byte-identical to the
    // original chain.
    const softCutoff = MOTION_MUSIC_SOFTNESSES[args.musicSoftness ?? 'off'];
    const softness = softCutoff === 0 ? '' : `lowpass=f=${softCutoff},`;
    // Optional bass cut (highpass) beside the softness lowpass, same
    // spot in the chain, so the thinned bed is what gets levelled,
    // ducked and mixed; off adds nothing, byte-identical chain.
    const bassCutoff = MOTION_MUSIC_BASSES[args.musicBass ?? 'off'];
    const bassCut = bassCutoff === 0 ? '' : `highpass=f=${bassCutoff},`;
    // Optional voice-space dip (peaking EQ at 2.5kHz) beside the bass
    // cut and softness, same spot in the chain, so the scooped bed is
    // what gets levelled, ducked and mixed; off adds nothing.
    const midGain = MOTION_MUSIC_MIDS[args.musicMid ?? 'off'];
    const midCut = midGain === 0 ? '' : `equalizer=f=2500:t=q:w=0.8:g=${midGain},`;
    // Optional brightness (treble shelf) before the softness
    // lowpass, same spot in the chain, so a lifted bed is what gets
    // levelled, ducked and mixed, and softness can still tame it;
    // off adds nothing, byte-identical chain.
    const brightnessCut = MOTION_MUSIC_BRIGHTNESSES[args.musicBrightness ?? 'off'];
    // Optional warmth (bass shelf) before the bass-cut highpass,
    // same spot in the chain, so a lifted bed is what gets
    // levelled, ducked and mixed, and the cut can still tame it;
    // off adds nothing, byte-identical chain.
    const warmthCut = MOTION_MUSIC_WARMTHS[args.musicWarmth ?? 'off'];
    // Optional presence lift (peaking EQ at 2.5kHz) after the
    // voice-space dip, same spot in the chain, so a forward bed is
    // what gets levelled, ducked and mixed; off adds nothing,
    // byte-identical chain.
    const presenceGain = MOTION_MUSIC_PRESENCES[args.musicPresence ?? 'off'];
    const presenceCut = presenceGain === 0 ? '' : `equalizer=f=2500:t=q:w=0.8:g=${presenceGain},`;
    // Optional body lift (peaking EQ at 400Hz) after the presence
    // lift, same spot in the chain, so a fuller bed is what gets
    // levelled, ducked and mixed; off adds nothing, byte-identical
    // chain.
    const bodyGain = MOTION_MUSIC_BODIES[args.musicBody ?? 'off'];
    const bodyCut = bodyGain === 0 ? '' : `equalizer=f=400:t=q:w=0.8:g=${bodyGain},`;
    // Optional stereo narrowing (crossfeed pan) after the tone
    // shaping, same spot in the chain, so the narrowed bed is what
    // gets levelled, ducked and mixed; aformat first so a mono bed
    // upmixes instead of failing the pan. off adds nothing.
    const widthCut = MOTION_MUSIC_WIDTHS[args.musicWidth ?? 'off'];
    // Optional loudness evening: single-pass loudnorm to the music
    // target after the tone shaping and before gain/fades, so a
    // quiet or hot bed lands at the same level under the voice at
    // the same volume setting; off adds nothing, byte-identical.
    const musicNormalize = args.musicNormalize
      ? `loudnorm=I=${MOTION_MUSIC_NORMALIZE_LUFS}:TP=-2:LRA=11,aresample=44100,` : '';
    // Optional music compression after the tone shaping and before
    // loudnorm/gain/fades, so the evened bed is what gets levelled,
    // ducked and mixed; off adds nothing, byte-identical chain.
    const musicCompression = MOTION_MUSIC_COMPRESSIONS[args.musicCompression ?? 'off'];
    // Optional tempo (atempo, pitch unchanged) right after the head:
    // the head trims total*factor source seconds (the looped input
    // never runs out, and the skipped-intro loop covers it too) so
    // the retimed bed still spans the whole clip and the fades,
    // ducking and mix see a full-length bed; normal adds nothing and
    // trims exactly as before, byte-identical chain.
    const tempoFactor = MOTION_MUSIC_TEMPOS[args.musicTempo ?? 'normal'];
    const musicTempo = tempoFactor === 1 ? '' : `atempo=${tempoFactor},`;
    const musicSourceSeconds = total * tempoFactor;
    const musicHead = skipSeconds === 0
      ? `aresample=44100,atrim=0:${musicSourceSeconds.toFixed(3)},asetpts=N/SR/TB`
      : `aresample=44100,atrim=start=${skipSeconds.toFixed(3)},asetpts=N/SR/TB,`
        + `aloop=loop=-1:size=2147483647,apad,atrim=0:${musicSourceSeconds.toFixed(3)},asetpts=N/SR/TB`;
    const musicPitch = MOTION_MUSIC_PITCHES[args.musicPitch ?? 'off'];
    const musicReverb = MOTION_MUSIC_REVERBS[args.musicReverb ?? 'off'];
    // Optional start delay (adelay) after compression/loudnorm so
    // the silence never skews levelling, re-trimmed to the clip so
    // gain/fades/ducking/mix see a full-length bed whose tail is
    // cut, never pushed past the end; none adds nothing.
    const musicDelay = musicDelaySeconds === 0 ? ''
      : `adelay=${Math.round(musicDelaySeconds * 1000)}:all=1,`
        + `atrim=0:${total.toFixed(3)},asetpts=N/SR/TB,`;
    parts.push(`[${musicIdx}:a]${musicHead},${musicTempo}${musicPitch}${musicReverb}${warmthCut}${bassCut}${midCut}${presenceCut}${bodyCut}${brightnessCut}${softness}${widthCut}${musicCompression}${musicNormalize}${musicDelay}volume=${vol}${fadeChain}[music]`);
    if (args.hasAudio) {
      const voiceChain = voiceBase;
      if (args.musicDucking) {
        // Sidechain ducking: a copy of the voice keys a compressor on
        // the music, so the bed drops while he speaks and recovers in
        // the gaps; the voice itself is untouched. Threshold low
        // enough for quiet TTS, release long enough to not pump
        // between words.
        parts.push(`${voiceChain},asplit=2[voice][voicekey]`);
        const ducking = MOTION_MUSIC_DUCKING_STRENGTHS[args.musicDuckingStrength ?? 'normal'];
        parts.push(`[music][voicekey]sidechaincompress=${ducking}[ducked]`);
        parts.push(`[voice][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0${audioFadeChain}[aout]`);
      } else {
        parts.push(`${voiceChain}[voice]`);
        parts.push(`[voice][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0${audioFadeChain}[aout]`);
      }
    } else {
      parts.push(audioFadeChain ? `[music]${audioFadeChain.slice(1)}[aout]` : '[music]anull[aout]');
    }
  }
  return parts.join(';');
}

function runFfmpeg(ffmpegArgs: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnMediaProcess(ffmpegBin(), ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'], cwd });
    let stderr = '';
    child.stderr?.on('data', (c: Buffer) => { stderr = (stderr + c.toString()).slice(-12000); });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('motion video render timed out'));
    }, RENDER_TIMEOUT_MS);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg motion render failed (${code}):\n${stderr.trim() || '(ffmpeg wrote nothing)'}\ncommand: ${ffmpegBin()} ${ffmpegArgs.join(' ')}`));
    });
  });
}

export async function renderMotionSequence(args: {
  scenes: { inputPath: string; motion: MotionKind; caption?: string; durationSeconds?: number }[];
  audioPath?: string;
  musicPath?: string;
  musicVolume?: number;
  voiceVolume?: number;
  musicDucking?: boolean;
  voiceNormalize?: boolean;
  voiceSpeed?: MotionVoiceSpeed;
  voiceClarity?: MotionVoiceClarity;
  voiceTrimSilence?: boolean;
  voiceCompression?: MotionVoiceCompression;
  voiceDenoise?: MotionVoiceDenoise;
  /** Voice de-ess preset (default off, as recorded). */
  voiceDeess?: MotionVoiceDeess;
  /** Voice warmth preset (default off, as recorded). */
  voiceWarmth?: MotionVoiceWarmth;
  voiceBody?: MotionVoiceBody;
  voiceBrightness?: MotionVoiceBrightness;
  voiceSoftness?: MotionVoiceSoftness;
  /** Voice noise-gate preset (default off, as recorded). */
  voiceGate?: MotionVoiceGate;
  voiceReverb?: MotionVoiceReverb;
  voicePitch?: MotionVoicePitch;
  voiceDelay?: MotionVoiceDelay;
  musicStart?: MotionMusicStart;
  musicSoftness?: MotionMusicSoftness;
  musicBass?: MotionMusicBass;
  musicMid?: MotionMusicMid;
  musicBrightness?: MotionMusicBrightness;
  musicWarmth?: MotionMusicWarmth;
  musicPresence?: MotionMusicPresence;
  musicBody?: MotionMusicBody;
  musicWidth?: MotionMusicWidth;
  musicFade?: MotionMusicFade;
  musicNormalize?: boolean;
  musicCompression?: MotionMusicCompression;
  musicTempo?: MotionMusicTempo;
  musicPitch?: MotionMusicPitch;
  musicReverb?: MotionMusicReverb;
  musicDelay?: MotionMusicDelay;
  musicDuckingStrength?: MotionMusicDuckingStrength;
  audioFade?: boolean;
  outputPath: string;
  /** Seconds per scene. */
  durationSeconds: number;
  ratio: MotionRatio;
  quality?: MotionQuality;
  captionSize?: MotionCaptionSize;
  captionPosition?: MotionCaptionPosition;
  captionBoxed?: boolean;
  captionColor?: MotionCaptionColor;
  captionOutline?: MotionCaptionOutline;
  captionShadow?: MotionCaptionShadow;
  captionBoxOpacity?: MotionCaptionBoxOpacity;
  captionLift?: MotionCaptionLift;
  captionWidth?: MotionCaptionWidth;
  captionAlign?: MotionCaptionAlign;
  transition?: MotionTransition;
  transitionSpeed?: MotionTransitionSpeed;
  logoPath?: string;
  logoPosition?: MotionLogoPosition;
  logoSize?: MotionLogoSize;
  logoOpacity?: number;
  clipFade?: MotionClipFade;
  imageFit?: MotionImageFit;
  cropFocus?: MotionCropFocus;
  motionIntensity?: MotionIntensity;
  frameRate?: MotionFrameRate;
  colorGrade?: MotionColorGrade;
  vignette?: MotionVignette;
  grain?: MotionGrain;
  progressBar?: MotionProgressBar;
  progressBarColor?: MotionProgressBarColor;
  frameBorder?: MotionFrameBorder;
  flipHorizontal?: boolean;
  imageRotation?: MotionImageRotation;
  imageTone?: MotionImageTone;
  imageSharpness?: MotionImageSharpness;
  imageDenoise?: MotionImageDenoise;
  sceneCounter?: boolean;
  brandText?: string;
  hookText?: string;
  ctaText?: string;
}): Promise<void> {
  const sceneSeconds = args.scenes.map((s) => s.durationSeconds ?? args.durationSeconds);
  const overlap = MOTION_TRANSITION_SPEEDS[args.transitionSpeed ?? 'normal'];
  const total = motionTotalSeconds(sceneSeconds, overlap);
  const ass = buildMotionAss({
    captions: args.scenes.map((s) => s.caption),
    ratio: args.ratio, quality: args.quality, sceneSeconds,
    captionSize: args.captionSize,
    captionPosition: args.captionPosition,
    captionBoxed: args.captionBoxed,
    captionColor: args.captionColor,
    captionOutline: args.captionOutline,
    captionShadow: args.captionShadow,
    captionBoxOpacity: args.captionBoxOpacity,
    captionLift: args.captionLift,
    captionWidth: args.captionWidth,
    captionAlign: args.captionAlign,
    transitionSeconds: overlap,
    sceneCounter: args.sceneCounter,
    brandText: args.brandText,
    hookText: args.hookText,
    ctaText: args.ctaText,
  });
  // The ASS file lives in its own temp dir and ffmpeg runs there, so the
  // filter references a bare filename — no path escaping on any platform.
  const assDir = ass ? await mkdtemp(join(tmpdir(), 'occ-motion-ass-')) : undefined;
  try {
  if (ass && assDir) await writeFile(join(assDir, 'captions.ass'), ass, 'utf8');
  const ffmpegArgs = ['-y', ...ffmpegThreadArgs()];
  for (const scene of args.scenes) ffmpegArgs.push('-loop', '1', '-i', scene.inputPath);
  if (args.audioPath) ffmpegArgs.push('-i', args.audioPath);
  // A skipped intro loops in-filter via aloop (see motionSequenceFilter),
  // so that input must arrive un-looped or aloop never sees EOF.
  if (args.musicPath) {
    if (MOTION_MUSIC_STARTS[args.musicStart ?? 'start'] === 0) {
      ffmpegArgs.push('-stream_loop', '-1');
    }
    ffmpegArgs.push('-i', args.musicPath);
  }
  if (args.logoPath) ffmpegArgs.push('-loop', '1', '-i', args.logoPath);
  ffmpegArgs.push(
    '-filter_complex', motionSequenceFilter({
      scenes: args.scenes.map((s, i) => ({ motion: s.motion, durationSeconds: sceneSeconds[i] })),
      ratio: args.ratio, quality: args.quality,
      hasAudio: Boolean(args.audioPath),
      hasMusic: Boolean(args.musicPath),
      musicVolume: args.musicVolume,
      voiceVolume: args.voiceVolume,
      musicDucking: args.musicDucking,
      voiceNormalize: args.voiceNormalize,
      voiceSpeed: args.voiceSpeed,
      voiceClarity: args.voiceClarity,
      voiceTrimSilence: args.voiceTrimSilence,
      voiceCompression: args.voiceCompression,
      voiceDenoise: args.voiceDenoise,
      voiceDeess: args.voiceDeess,
      voiceWarmth: args.voiceWarmth,
      voiceBody: args.voiceBody,
      voiceBrightness: args.voiceBrightness,
      voiceSoftness: args.voiceSoftness,
      voiceGate: args.voiceGate,
      voiceReverb: args.voiceReverb,
      voicePitch: args.voicePitch,
      voiceDelay: args.voiceDelay,
      musicStart: args.musicStart,
      musicSoftness: args.musicSoftness,
      musicBass: args.musicBass,
      musicMid: args.musicMid,
      musicBrightness: args.musicBrightness,
      musicWarmth: args.musicWarmth,
      musicPresence: args.musicPresence,
      musicBody: args.musicBody,
      musicWidth: args.musicWidth,
      musicFade: args.musicFade,
      musicNormalize: args.musicNormalize,
      musicCompression: args.musicCompression,
      musicTempo: args.musicTempo,
      musicPitch: args.musicPitch,
      musicReverb: args.musicReverb,
      musicDelay: args.musicDelay,
      musicDuckingStrength: args.musicDuckingStrength,
      audioFade: args.audioFade,
      captionsFile: ass ? 'captions.ass' : undefined,
      transition: args.transition,
      transitionSpeed: args.transitionSpeed,
      hasLogo: Boolean(args.logoPath),
      logoPosition: args.logoPosition,
      logoSize: args.logoSize,
      logoOpacity: args.logoOpacity,
      clipFade: args.clipFade,
      imageFit: args.imageFit,
      cropFocus: args.cropFocus,
      motionIntensity: args.motionIntensity,
      frameRate: args.frameRate,
      colorGrade: args.colorGrade,
      vignette: args.vignette,
      grain: args.grain,
      progressBar: args.progressBar,
      progressBarColor: args.progressBarColor,
      frameBorder: args.frameBorder,
      flipHorizontal: args.flipHorizontal,
      imageRotation: args.imageRotation,
      imageTone: args.imageTone,
      imageSharpness: args.imageSharpness,
      imageDenoise: args.imageDenoise,
    }),
    '-map', args.clipFade && args.clipFade !== 'none' ? '[vfade]'
      : args.frameBorder && args.frameBorder !== 'none' ? '[vborder]'
        : args.progressBar && args.progressBar !== 'none' ? '[vprog]'
        : args.logoPath ? '[vlogo]' : ass ? '[vcap]' : '[vout]',
    ...(args.audioPath || args.musicPath ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '160k'] : []),
    '-t', total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-movflags', '+faststart', '-f', 'mp4',
    args.outputPath,
  );
  await runFfmpeg(ffmpegArgs, assDir);
  } finally {
    if (assDir) await rm(assDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function renderMotionVideo(args: {
  inputPath: string;
  outputPath: string;
  durationSeconds: number;
  motion: MotionKind;
  ratio: MotionRatio;
}): Promise<void> {
  return renderMotionSequence({
    scenes: [{ inputPath: args.inputPath, motion: args.motion }],
    outputPath: args.outputPath,
    durationSeconds: args.durationSeconds,
    ratio: args.ratio,
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_JSON) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

export function motionVideoPlugin(): Plugin {
  return {
    name: 'openchatcut-motion-video',
    configureServer(server) {
      server.middlewares.use('/generate/motion-video', async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed — use POST' });
          return;
        }
        let request: MotionVideoRequest;
        try {
          request = parseMotionVideoRequest(await readJson(req));
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
          return;
        }
        const scenes: { inputPath: string; motion: MotionKind; caption?: string; durationSeconds: number }[] = [];
        for (const scene of request.scenes) {
          const name = uploadNameFromSrc(scene.src) as string;
          const inputPath = resolveUploadFile(name);
          if (!inputPath) {
            sendJson(res, 404, { error: `media not found: ${name}` });
            return;
          }
          scenes.push({ inputPath, motion: scene.motion, caption: scene.caption, durationSeconds: scene.durationSeconds });
        }
        let audioPath: string | undefined;
        let musicPath: string | undefined;
        let logoPath: string | undefined;
        for (const [src, assign] of [
          [request.audioSrc, (v: string) => { audioPath = v; }],
          [request.musicSrc, (v: string) => { musicPath = v; }],
          [request.logoSrc, (v: string) => { logoPath = v; }],
        ] as const) {
          if (!src) continue;
          const name = uploadNameFromSrc(src) as string;
          const resolved = resolveUploadFile(name);
          if (!resolved) {
            sendJson(res, 404, { error: `media not found: ${name}` });
            return;
          }
          assign(resolved);
        }
        const name = uploadNameFromSrc(request.src) as string;
        const stem = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_\u0600-\u06FF-]+/g, '_').slice(0, 60) || 'image';
        const outName = `${stem}.motion-${request.scenes.length}scenes-${Date.now()}.mp4`;
        const dir = uploadDir();
        const partPath = join(dir, `.${outName}.part`);
        const outPath = join(dir, outName);
        try {
          await mkdir(dir, { recursive: true });
          await renderMotionSequence({
            scenes, audioPath, musicPath, musicVolume: request.musicVolume,
            voiceVolume: request.voiceVolume, musicDucking: request.musicDucking,
            voiceNormalize: request.voiceNormalize,
            voiceSpeed: request.voiceSpeed,
            voiceClarity: request.voiceClarity,
            voiceTrimSilence: request.voiceTrimSilence,
            voiceCompression: request.voiceCompression,
            voiceDenoise: request.voiceDenoise,
            voiceDeess: request.voiceDeess,
            voiceWarmth: request.voiceWarmth,
            voiceBody: request.voiceBody,
            voiceBrightness: request.voiceBrightness,
            voiceSoftness: request.voiceSoftness,
            voiceGate: request.voiceGate,
            voiceReverb: request.voiceReverb,
            voicePitch: request.voicePitch,
            voiceDelay: request.voiceDelay,
            musicStart: request.musicStart,
            musicSoftness: request.musicSoftness,
            musicBass: request.musicBass,
            musicMid: request.musicMid,
            musicBrightness: request.musicBrightness,
            musicWarmth: request.musicWarmth,
            musicPresence: request.musicPresence,
            musicBody: request.musicBody,
            musicWidth: request.musicWidth,
            musicFade: request.musicFade,
            musicNormalize: request.musicNormalize,
            musicCompression: request.musicCompression,
            musicTempo: request.musicTempo,
            musicPitch: request.musicPitch,
            musicReverb: request.musicReverb,
            musicDelay: request.musicDelay,
            musicDuckingStrength: request.musicDuckingStrength,
            audioFade: request.audioFade,
            outputPath: partPath,
            durationSeconds: request.durationSeconds, ratio: request.ratio,
            quality: request.quality,
            captionSize: request.captionSize,
            captionPosition: request.captionPosition,
            captionBoxed: request.captionBoxed,
            captionColor: request.captionColor,
            captionOutline: request.captionOutline,
            captionShadow: request.captionShadow,
            captionBoxOpacity: request.captionBoxOpacity,
            captionLift: request.captionLift,
            captionWidth: request.captionWidth,
            captionAlign: request.captionAlign,
            transition: request.transition,
            transitionSpeed: request.transitionSpeed,
            logoPath,
            logoPosition: request.logoPosition,
            logoSize: request.logoSize,
            logoOpacity: request.logoOpacity,
            clipFade: request.clipFade,
            imageFit: request.imageFit,
            cropFocus: request.cropFocus,
            motionIntensity: request.motionIntensity,
            frameRate: request.frameRate,
            colorGrade: request.colorGrade,
            vignette: request.vignette,
            grain: request.grain,
            progressBar: request.progressBar,
            progressBarColor: request.progressBarColor,
            frameBorder: request.frameBorder,
            flipHorizontal: request.flipHorizontal,
            imageRotation: request.imageRotation,
            imageTone: request.imageTone,
            imageSharpness: request.imageSharpness,
            imageDenoise: request.imageDenoise,
            sceneCounter: request.sceneCounter,
            brandText: request.brandText,
            hookText: request.hookText,
            ctaText: request.ctaText,
          });
          const info = await stat(partPath);
          if (!info.isFile() || info.size === 0) throw new Error('motion render produced no file');
          await rename(partPath, outPath);
          sendJson(res, 200, {
            path: `/media/uploads/${outName}`,
            durationSeconds: request.totalSeconds,
            scenes: request.scenes.length,
            hasAudio: Boolean(audioPath),
            hasMusic: Boolean(musicPath),
            musicDucking: Boolean(audioPath && musicPath && request.musicDucking),
            voiceNormalize: Boolean(audioPath && request.voiceNormalize),
            voiceSpeed: audioPath ? request.voiceSpeed : 'normal',
            voiceClarity: audioPath ? request.voiceClarity : 'off',
            voiceTrimSilence: Boolean(audioPath && request.voiceTrimSilence),
            voiceCompression: audioPath ? request.voiceCompression : 'off',
            voiceDenoise: audioPath ? request.voiceDenoise : 'off',
            voiceDeess: audioPath ? request.voiceDeess : 'off',
            voiceWarmth: audioPath ? request.voiceWarmth : 'off',
            voiceBody: audioPath ? request.voiceBody : 'off',
            voiceBrightness: audioPath ? request.voiceBrightness : 'off',
            voiceSoftness: audioPath ? request.voiceSoftness : 'off',
            voiceGate: audioPath ? request.voiceGate : 'off',
            voiceReverb: audioPath ? request.voiceReverb : 'off',
            voicePitch: audioPath ? request.voicePitch : 'off',
            voiceDelay: audioPath ? request.voiceDelay : 'none',
            musicStart: musicPath ? request.musicStart : 'start',
            musicSoftness: musicPath ? request.musicSoftness : 'off',
            musicBass: musicPath ? request.musicBass : 'off',
            musicMid: musicPath ? request.musicMid : 'off',
            musicBrightness: musicPath ? request.musicBrightness : 'off',
            musicWarmth: musicPath ? request.musicWarmth : 'off',
            musicPresence: musicPath ? request.musicPresence : 'off',
            musicBody: musicPath ? request.musicBody : 'off',
            musicWidth: musicPath ? request.musicWidth : 'off',
            musicFade: musicPath ? request.musicFade : 'normal',
            musicNormalize: Boolean(musicPath && request.musicNormalize),
            musicCompression: musicPath ? request.musicCompression : 'off',
            musicTempo: musicPath ? request.musicTempo : 'normal',
            musicPitch: musicPath ? request.musicPitch : 'off',
            musicReverb: musicPath ? request.musicReverb : 'off',
            musicDelay: musicPath ? request.musicDelay : 'none',
            musicDuckingStrength: audioPath && musicPath && request.musicDucking ? request.musicDuckingStrength : 'normal',
            audioFade: Boolean((audioPath || musicPath) && request.audioFade),
            hasCaptions: request.scenes.some((s) => s.caption),
            captionSize: request.captionSize,
            captionPosition: request.captionPosition,
            captionBoxed: request.captionBoxed,
            captionColor: request.captionColor,
            captionOutline: request.captionOutline,
            captionShadow: request.captionShadow,
            captionBoxOpacity: request.captionBoxOpacity,
            captionLift: request.captionLift,
            captionWidth: request.captionWidth,
            captionAlign: request.captionAlign,
            transition: request.transition,
            transitionSpeed: request.transitionSpeed,
            hasLogo: Boolean(logoPath),
            logoPosition: request.logoPosition,
            logoSize: request.logoSize,
            logoOpacity: request.logoOpacity,
            clipFade: request.clipFade,
            imageFit: request.imageFit,
            cropFocus: request.cropFocus,
            motionIntensity: request.motionIntensity,
            frameRate: request.frameRate,
            colorGrade: request.colorGrade,
            vignette: request.vignette,
            grain: request.grain,
            progressBar: request.progressBar,
            progressBarColor: request.progressBarColor,
            frameBorder: request.frameBorder,
            flipHorizontal: request.flipHorizontal,
            imageRotation: request.imageRotation,
            imageTone: request.imageTone,
            imageSharpness: request.imageSharpness,
            imageDenoise: request.imageDenoise,
            sceneCounter: request.sceneCounter,
            brandText: request.brandText,
            hookText: request.hookText,
            ctaText: request.ctaText,
            motion: request.motion,
            ratio: request.ratio,
            quality: request.quality,
            ...motionDimensions(request.ratio, request.quality),
          });
        } catch (err) {
          await unlink(partPath).catch(() => undefined);
          sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}
