import type {
  MotionCaptionAlign, MotionCaptionBoxOpacity, MotionCaptionLift, MotionCaptionWidth, MotionCaptionColor, MotionCaptionOutline, MotionCaptionPosition, MotionCaptionShadow, MotionCaptionSize, MotionClipFade,
  MotionColorGrade, MotionCropFocus, MotionFrameRate, MotionImageFit, MotionIntensity,
  MotionKind,
  MotionLogoPosition, MotionLogoSize, MotionQuality,
  MotionFrameBorder, MotionGrain, MotionImageDenoise, MotionImageRotation, MotionImageSharpness, MotionImageTone, MotionProgressBar, MotionProgressBarColor, MotionRatio, MotionTransition, MotionTransitionSpeed, MotionMusicBass, MotionMusicCompression, MotionMusicFade, MotionMusicTempo, MotionMusicPitch, MotionMusicReverb, MotionMusicDelay, MotionMusicDuckingStrength, MotionMusicMid, MotionMusicBrightness, MotionMusicWarmth, MotionMusicPresence, MotionMusicBody, MotionMusicSoftness, MotionMusicWidth, MotionMusicStart, MotionVignette, MotionVoiceClarity, MotionVoiceCompression, MotionVoiceDeess, MotionVoiceDelay, MotionVoiceWarmth, MotionVoiceBody, MotionVoiceBrightness, MotionVoiceSoftness, MotionVoiceGate, MotionVoiceReverb, MotionVoicePitch, MotionVoiceDenoise, MotionVoiceSpeed,
} from './motion';
import {
  MOTION_SCENE_LIMIT, MOTION_SCENE_MAX_SECONDS, MOTION_SCENE_MIN_SECONDS,
  type MotionSceneDraft,
} from './motion-scenes';

/**
 * Autosaved draft of the local motion-video studio (scenes, captions,
 * script, voice/music picks and render settings) so closing the panel
 * or the app does not lose a half-built shorts sequence. Stored only in
 * this browser's localStorage — nothing leaves the device.
 *
 * Only durable pool paths (/media/...) are persisted: blob:/data: srcs
 * are transient upload placeholders that are dead after a reload, so a
 * scene still pointing at one is dropped rather than restored broken.
 */
export interface MotionDraft {
  scenes: MotionSceneDraft[];
  audioSrc: string;
  musicSrc: string;
  musicVolume: number;
  /** Voice volume percent 0–150 (100 = as recorded). */
  voiceVolume: number;
  /** Duck music under the voice automatically. */
  musicDucking: boolean;
  /** Even out voice loudness automatically. */
  voiceNormalize: boolean;
  /** Voice playback speed preset (normal = as recorded). */
  voiceSpeed: MotionVoiceSpeed;
  /** Voice clarity preset (off = as recorded). */
  voiceClarity: MotionVoiceClarity;
  /** Trim silence off both ends of the voice. */
  voiceTrimSilence: boolean;
  /** Voice compression preset (off = as recorded). */
  voiceCompression: MotionVoiceCompression;
  /** Voice denoise preset (off = as recorded). */
  voiceDenoise: MotionVoiceDenoise;
  /** Voice de-ess preset (off = as recorded). */
  voiceDeess: MotionVoiceDeess;
  voiceWarmth: MotionVoiceWarmth;
  voiceBody: MotionVoiceBody;
  voiceBrightness: MotionVoiceBrightness;
  voiceSoftness: MotionVoiceSoftness;
  voiceGate: MotionVoiceGate;
  voiceReverb: MotionVoiceReverb;
  voicePitch: MotionVoicePitch;
  /** Voice start delay preset (none = starts with the clip). */
  voiceDelay: MotionVoiceDelay;
  /** Music start preset (start = from the track beginning). */
  musicStart: MotionMusicStart;
  /** Music softness preset (off = as recorded). */
  musicSoftness: MotionMusicSoftness;
  musicBass: MotionMusicBass;
  musicMid: MotionMusicMid;
  musicBrightness: MotionMusicBrightness;
  musicWarmth: MotionMusicWarmth;
  musicPresence: MotionMusicPresence;
  musicBody: MotionMusicBody;
  musicWidth: MotionMusicWidth;
  musicFade: MotionMusicFade;
  /** Even out music loudness automatically. */
  musicNormalize: boolean;
  /** Music compression preset (off = as recorded). */
  musicCompression: MotionMusicCompression;
  /** Music tempo preset (normal = as recorded). */
  musicTempo: MotionMusicTempo;
  /** Music pitch preset (off = as recorded). */
  musicPitch: MotionMusicPitch;
  musicReverb: MotionMusicReverb;
  musicDelay: MotionMusicDelay;
  musicDuckingStrength: MotionMusicDuckingStrength;
  /** Fade the finished audio mix in/out at the clip edges. */
  audioFade: boolean;
  motion: MotionKind;
  ratio: MotionRatio;
  quality: MotionQuality;
  seconds: number;
  script: string;
  captionSize: MotionCaptionSize;
  captionPosition: MotionCaptionPosition;
  captionBoxed: boolean;
  captionColor: MotionCaptionColor;
  /** Burned-caption outline strength (normal = the original). */
  captionOutline: MotionCaptionOutline;
  /** Burned-caption drop shadow (none = the original). */
  captionShadow: MotionCaptionShadow;
  /** Boxed-caption background opacity (solid = the original). */
  captionBoxOpacity: MotionCaptionBoxOpacity;
  /** Caption distance from edge (normal = the original). */
  captionLift: MotionCaptionLift;
  captionWidth: MotionCaptionWidth;
  captionAlign: MotionCaptionAlign;
  transition: MotionTransition;
  transitionSpeed: MotionTransitionSpeed;
  logoSrc: string;
  logoPosition: MotionLogoPosition;
  logoSize: MotionLogoSize;
  /** Logo opacity percent 10–100. */
  logoOpacity: number;
  clipFade: MotionClipFade;
  imageFit: MotionImageFit;
  /** Cover-crop focal point (crop fit only). */
  cropFocus: MotionCropFocus;
  /** Camera-move strength for all scenes. */
  motionIntensity: MotionIntensity;
  /** Output frame rate (24/30/60). */
  frameRate: MotionFrameRate;
  /** Colour-grade preset for the stills. */
  colorGrade: MotionColorGrade;
  /** Edge-darkening vignette for the stills. */
  vignette: MotionVignette;
  /** Film grain for the stills. */
  grain: MotionGrain;
  /** Playback progress bar on the finished clip. */
  progressBar: MotionProgressBar;
  /** Progress-bar colour (orange = the original bar). */
  progressBarColor: MotionProgressBarColor;
  /** Brand frame border around the finished clip. */
  frameBorder: MotionFrameBorder;
  /** Mirror the stills horizontally (selfie fix). */
  flipHorizontal: boolean;
  /** Clockwise rotation for sideways stills (0 = as shot). */
  imageRotation: MotionImageRotation;
  /** Brightness/contrast fix for the stills. */
  imageTone: MotionImageTone;
  /** Sharpening for soft/blurry stills. */
  imageSharpness: MotionImageSharpness;
  /** Denoising for noisy stills. */
  imageDenoise: MotionImageDenoise;
  /** Burn a scene counter (e.g. 2/5) at the top left. */
  sceneCounter: boolean;
  /** Brand text burned top-center for the whole clip (empty = none). */
  brandText: string;
  /** Big hook title burned center-screen over the first scene (empty = none). */
  hookText: string;
  /** Call-to-action burned over the last scene (empty = none). */
  ctaText: string;
}

export const MOTION_DRAFT_KEY = 'cc.studio.motionDraft.v1';

const MOTIONS: MotionKind[] = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'static'];
const RATIOS: MotionRatio[] = ['9:16', '16:9', '1:1', '4:5'];
const QUALITIES: MotionQuality[] = ['standard', 'high'];
const CAPTION_SIZES: MotionCaptionSize[] = ['small', 'medium', 'large'];
const CAPTION_POSITIONS: MotionCaptionPosition[] = ['bottom', 'middle', 'top'];
const CAPTION_COLORS: MotionCaptionColor[] = ['white', 'yellow', 'orange', 'navy'];
const CAPTION_OUTLINES: MotionCaptionOutline[] = ['light', 'normal', 'strong'];
const CAPTION_SHADOWS: MotionCaptionShadow[] = ['none', 'light', 'strong'];
const CAPTION_BOX_OPACITIES: MotionCaptionBoxOpacity[] = ['solid', 'semi', 'faint'];
const CAPTION_LIFTS: MotionCaptionLift[] = ['normal', 'raised', 'high'];
const CAPTION_WIDTHS: MotionCaptionWidth[] = ['normal', 'narrow', 'wide'];
const CAPTION_ALIGNS: MotionCaptionAlign[] = ['center', 'right', 'left'];
const TRANSITIONS: MotionTransition[] = ['fade', 'fadeblack', 'fadewhite', 'slideleft'];
const TRANSITION_SPEEDS: MotionTransitionSpeed[] = ['fast', 'normal', 'slow'];
const LOGO_POSITIONS: MotionLogoPosition[] = ['top-right', 'top-left', 'bottom-right', 'bottom-left'];
const LOGO_SIZES: MotionLogoSize[] = ['small', 'medium', 'large'];
const CLIP_FADES: MotionClipFade[] = ['none', 'black', 'white'];
const IMAGE_FITS: MotionImageFit[] = ['crop', 'blur', 'bars'];
const CROP_FOCUSES: MotionCropFocus[] = ['center', 'top', 'bottom', 'left', 'right'];
const MOTION_INTENSITIES: MotionIntensity[] = ['subtle', 'normal', 'strong'];
const FRAME_RATES: MotionFrameRate[] = [24, 30, 60];
const COLOR_GRADES: MotionColorGrade[] = ['none', 'vivid', 'warm', 'cool', 'mono'];
const VIGNETTES: MotionVignette[] = ['none', 'light', 'strong'];
const GRAINS: MotionGrain[] = ['none', 'light', 'strong'];
const PROGRESS_BARS: MotionProgressBar[] = ['none', 'bottom', 'top'];
const PROGRESS_BAR_COLORS: MotionProgressBarColor[] = ['orange', 'navy', 'white', 'yellow'];
const FRAME_BORDERS: MotionFrameBorder[] = ['none', 'orange', 'navy', 'white'];
const IMAGE_ROTATIONS: MotionImageRotation[] = [0, 90, 180, 270];
const IMAGE_TONES: MotionImageTone[] = ['none', 'brighter', 'darker', 'contrast'];
const IMAGE_SHARPNESSES: MotionImageSharpness[] = ['none', 'light', 'strong'];
const IMAGE_DENOISES: MotionImageDenoise[] = ['none', 'light', 'strong'];
const VOICE_SPEEDS: MotionVoiceSpeed[] = ['slow', 'normal', 'fast', 'faster'];
const VOICE_CLARITIES: MotionVoiceClarity[] = ['off', 'light', 'strong'];
const VOICE_COMPRESSIONS: MotionVoiceCompression[] = ['off', 'light', 'strong'];
const VOICE_DENOISES: MotionVoiceDenoise[] = ['off', 'light', 'strong'];
const VOICE_DEESSES: MotionVoiceDeess[] = ['off', 'light', 'strong'];
const VOICE_WARMTHS: MotionVoiceWarmth[] = ['off', 'light', 'strong'];
const VOICE_BODIES: MotionVoiceBody[] = ['off', 'light', 'strong'];
const VOICE_BRIGHTNESSES: MotionVoiceBrightness[] = ['off', 'light', 'strong'];
const VOICE_SOFTNESSES: MotionVoiceSoftness[] = ['off', 'light', 'strong'];
const VOICE_GATES: MotionVoiceGate[] = ['off', 'light', 'strong'];
const VOICE_REVERBS: MotionVoiceReverb[] = ['off', 'light', 'strong'];
const VOICE_PITCHES: MotionVoicePitch[] = ['off', 'lower', 'deep', 'higher'];
const VOICE_DELAYS: MotionVoiceDelay[] = ['none', 'half', 'one', 'two'];
const MUSIC_STARTS: MotionMusicStart[] = ['start', 'skip5', 'skip15', 'skip30'];
const MUSIC_SOFTNESSES: MotionMusicSoftness[] = ['off', 'light', 'strong'];
const MUSIC_BASSES: MotionMusicBass[] = ['off', 'light', 'strong'];
const MUSIC_MIDS: MotionMusicMid[] = ['off', 'light', 'strong'];
const MUSIC_BRIGHTNESSES: MotionMusicBrightness[] = ['off', 'light', 'strong'];
const MUSIC_WARMTHS: MotionMusicWarmth[] = ['off', 'light', 'strong'];
const MUSIC_PRESENCES: MotionMusicPresence[] = ['off', 'light', 'strong'];
const MUSIC_BODIES: MotionMusicBody[] = ['off', 'light', 'strong'];
const MUSIC_WIDTHS: MotionMusicWidth[] = ['off', 'light', 'strong'];
const MUSIC_FADES: MotionMusicFade[] = ['none', 'short', 'normal', 'long'];
const MUSIC_COMPRESSIONS: MotionMusicCompression[] = ['off', 'light', 'strong'];
const MUSIC_TEMPOS: MotionMusicTempo[] = ['slower', 'normal', 'faster', 'fastest'];
const MUSIC_PITCHES: MotionMusicPitch[] = ['off', 'lower', 'deep', 'higher'];
const MUSIC_REVERBS: MotionMusicReverb[] = ['off', 'light', 'strong'];
const MUSIC_DELAYS: MotionMusicDelay[] = ['none', 'half', 'one', 'two'];
const MUSIC_DUCKING_STRENGTHS: MotionMusicDuckingStrength[] = ['light', 'normal', 'strong'];
const CAPTION_MAX = 280;
const BRAND_TEXT_MAX = 60;
const HOOK_TEXT_MAX = 80;
const CTA_TEXT_MAX = 80;
const SCRIPT_MAX = 8000;

export function emptyMotionDraft(): MotionDraft {
  return {
    scenes: [], audioSrc: '', musicSrc: '', musicVolume: 15, voiceVolume: 100,
    musicDucking: false, voiceNormalize: false, voiceSpeed: 'normal', voiceClarity: 'off', voiceTrimSilence: false, voiceCompression: 'off', voiceDenoise: 'off', voiceDeess: 'off', voiceWarmth: 'off', voiceBody: 'off', voiceBrightness: 'off', voiceSoftness: 'off', voiceGate: 'off', voiceReverb: 'off', voicePitch: 'off', voiceDelay: 'none', musicStart: 'start', musicSoftness: 'off', musicBass: 'off', musicMid: 'off', musicBrightness: 'off', musicWarmth: 'off', musicPresence: 'off', musicBody: 'off', musicWidth: 'off', musicFade: 'normal', musicNormalize: false, musicCompression: 'off', musicTempo: 'normal', musicPitch: 'off', musicReverb: 'off', musicDelay: 'none', musicDuckingStrength: 'normal', audioFade: false,
    motion: 'zoom-in', ratio: '9:16', quality: 'standard', seconds: 5, script: '',
    captionSize: 'medium', captionPosition: 'bottom', captionBoxed: false,
    captionColor: 'white', captionOutline: 'normal', captionShadow: 'none', captionBoxOpacity: 'solid', captionLift: 'normal', captionWidth: 'normal', captionAlign: 'center', transition: 'fade', transitionSpeed: 'normal',
    logoSrc: '', logoPosition: 'top-right', logoSize: 'medium', logoOpacity: 100,
    clipFade: 'none', imageFit: 'crop', cropFocus: 'center', motionIntensity: 'normal', frameRate: 30,
    colorGrade: 'none', vignette: 'none', grain: 'none', progressBar: 'none', progressBarColor: 'orange', frameBorder: 'none', flipHorizontal: false, imageRotation: 0, imageTone: 'none', imageSharpness: 'none', imageDenoise: 'none', sceneCounter: false, brandText: '', hookText: '', ctaText: '',
  };
}

const isDurableSrc = (src: unknown): src is string =>
  typeof src === 'string' && src.startsWith('/media/') && !src.includes('..');

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function sanitizeScene(raw: unknown): MotionSceneDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (!isDurableSrc(s.src)) return null;
  const seconds = typeof s.seconds === 'number' && Number.isFinite(s.seconds)
    ? clamp(s.seconds, MOTION_SCENE_MIN_SECONDS, MOTION_SCENE_MAX_SECONDS)
    : '';
  return {
    id: typeof s.id === 'string' && s.id ? s.id : `scene_${Math.random().toString(36).slice(2)}`,
    src: s.src,
    name: typeof s.name === 'string' ? s.name.slice(0, 200) : '',
    caption: typeof s.caption === 'string' ? s.caption.slice(0, CAPTION_MAX) : '',
    motion: MOTIONS.includes(s.motion as MotionKind) ? (s.motion as MotionKind) : '',
    seconds,
  };
}

/** Validate a stored draft object; corrupt data yields null. */
function parseStoredDraft(parsed: unknown): MotionDraft | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const d = parsed as Record<string, unknown>;
  if (d.version !== 1) return null;
  const base = emptyMotionDraft();
  const seenIds = new Set<string>();
  const scenes = (Array.isArray(d.scenes) ? d.scenes : [])
    .map(sanitizeScene)
    .filter((s): s is MotionSceneDraft => s !== null)
    .filter((s) => (seenIds.has(s.id) ? false : (seenIds.add(s.id), true)))
    .slice(0, MOTION_SCENE_LIMIT);
  return {
    scenes,
    audioSrc: isDurableSrc(d.audioSrc) ? d.audioSrc : '',
    musicSrc: isDurableSrc(d.musicSrc) ? d.musicSrc : '',
    musicVolume: typeof d.musicVolume === 'number' && Number.isFinite(d.musicVolume)
      ? clamp(Math.round(d.musicVolume), 0, 100) : base.musicVolume,
    voiceVolume: typeof d.voiceVolume === 'number' && Number.isFinite(d.voiceVolume)
      ? clamp(Math.round(d.voiceVolume), 0, 150) : base.voiceVolume,
    musicDucking: d.musicDucking === true,
    voiceNormalize: d.voiceNormalize === true,
    voiceSpeed: VOICE_SPEEDS.includes(d.voiceSpeed as MotionVoiceSpeed)
      ? (d.voiceSpeed as MotionVoiceSpeed) : base.voiceSpeed,
    voiceClarity: VOICE_CLARITIES.includes(d.voiceClarity as MotionVoiceClarity)
      ? (d.voiceClarity as MotionVoiceClarity) : base.voiceClarity,
    voiceTrimSilence: d.voiceTrimSilence === true,
    voiceCompression: VOICE_COMPRESSIONS.includes(d.voiceCompression as MotionVoiceCompression)
      ? (d.voiceCompression as MotionVoiceCompression) : base.voiceCompression,
    voiceDenoise: VOICE_DENOISES.includes(d.voiceDenoise as MotionVoiceDenoise)
      ? (d.voiceDenoise as MotionVoiceDenoise) : base.voiceDenoise,
    voiceDeess: VOICE_DEESSES.includes(d.voiceDeess as MotionVoiceDeess)
      ? (d.voiceDeess as MotionVoiceDeess) : base.voiceDeess,
    voiceWarmth: VOICE_WARMTHS.includes(d.voiceWarmth as MotionVoiceWarmth)
      ? (d.voiceWarmth as MotionVoiceWarmth) : base.voiceWarmth,
    voiceBody: VOICE_BODIES.includes(d.voiceBody as MotionVoiceBody)
      ? (d.voiceBody as MotionVoiceBody) : base.voiceBody,
    voiceBrightness: VOICE_BRIGHTNESSES.includes(d.voiceBrightness as MotionVoiceBrightness)
      ? (d.voiceBrightness as MotionVoiceBrightness) : base.voiceBrightness,
    voiceSoftness: VOICE_SOFTNESSES.includes(d.voiceSoftness as MotionVoiceSoftness)
      ? (d.voiceSoftness as MotionVoiceSoftness) : base.voiceSoftness,
    voiceGate: VOICE_GATES.includes(d.voiceGate as MotionVoiceGate)
      ? (d.voiceGate as MotionVoiceGate) : base.voiceGate,
    voiceReverb: VOICE_REVERBS.includes(d.voiceReverb as MotionVoiceReverb)
      ? (d.voiceReverb as MotionVoiceReverb) : base.voiceReverb,
    voicePitch: VOICE_PITCHES.includes(d.voicePitch as MotionVoicePitch)
      ? (d.voicePitch as MotionVoicePitch) : base.voicePitch,
    voiceDelay: VOICE_DELAYS.includes(d.voiceDelay as MotionVoiceDelay)
      ? (d.voiceDelay as MotionVoiceDelay) : base.voiceDelay,
    musicStart: MUSIC_STARTS.includes(d.musicStart as MotionMusicStart)
      ? (d.musicStart as MotionMusicStart) : base.musicStart,
    musicSoftness: MUSIC_SOFTNESSES.includes(d.musicSoftness as MotionMusicSoftness)
      ? (d.musicSoftness as MotionMusicSoftness) : base.musicSoftness,
    musicBass: MUSIC_BASSES.includes(d.musicBass as MotionMusicBass)
      ? (d.musicBass as MotionMusicBass) : base.musicBass,
    musicMid: MUSIC_MIDS.includes(d.musicMid as MotionMusicMid)
      ? (d.musicMid as MotionMusicMid) : base.musicMid,
    musicBrightness: MUSIC_BRIGHTNESSES.includes(d.musicBrightness as MotionMusicBrightness)
      ? (d.musicBrightness as MotionMusicBrightness) : base.musicBrightness,
    musicWarmth: MUSIC_WARMTHS.includes(d.musicWarmth as MotionMusicWarmth)
      ? (d.musicWarmth as MotionMusicWarmth) : base.musicWarmth,
    musicPresence: MUSIC_PRESENCES.includes(d.musicPresence as MotionMusicPresence)
      ? (d.musicPresence as MotionMusicPresence) : base.musicPresence,
    musicBody: MUSIC_BODIES.includes(d.musicBody as MotionMusicBody)
      ? (d.musicBody as MotionMusicBody) : base.musicBody,
    musicWidth: MUSIC_WIDTHS.includes(d.musicWidth as MotionMusicWidth)
      ? (d.musicWidth as MotionMusicWidth) : base.musicWidth,
    musicFade: MUSIC_FADES.includes(d.musicFade as MotionMusicFade)
      ? (d.musicFade as MotionMusicFade) : base.musicFade,
    musicNormalize: d.musicNormalize === true,
    musicCompression: MUSIC_COMPRESSIONS.includes(d.musicCompression as MotionMusicCompression)
      ? (d.musicCompression as MotionMusicCompression) : base.musicCompression,
    musicTempo: MUSIC_TEMPOS.includes(d.musicTempo as MotionMusicTempo)
      ? (d.musicTempo as MotionMusicTempo) : base.musicTempo,
    musicPitch: MUSIC_PITCHES.includes(d.musicPitch as MotionMusicPitch)
      ? (d.musicPitch as MotionMusicPitch) : base.musicPitch,
    musicReverb: MUSIC_REVERBS.includes(d.musicReverb as MotionMusicReverb)
      ? (d.musicReverb as MotionMusicReverb) : base.musicReverb,
    musicDelay: MUSIC_DELAYS.includes(d.musicDelay as MotionMusicDelay)
      ? (d.musicDelay as MotionMusicDelay) : base.musicDelay,
    musicDuckingStrength: MUSIC_DUCKING_STRENGTHS.includes(d.musicDuckingStrength as MotionMusicDuckingStrength)
      ? (d.musicDuckingStrength as MotionMusicDuckingStrength) : base.musicDuckingStrength,
    audioFade: d.audioFade === true,
    motion: MOTIONS.includes(d.motion as MotionKind) ? (d.motion as MotionKind) : base.motion,
    ratio: RATIOS.includes(d.ratio as MotionRatio) ? (d.ratio as MotionRatio) : base.ratio,
    quality: QUALITIES.includes(d.quality as MotionQuality)
      ? (d.quality as MotionQuality) : base.quality,
    seconds: typeof d.seconds === 'number' && Number.isFinite(d.seconds)
      ? clamp(d.seconds, MOTION_SCENE_MIN_SECONDS, MOTION_SCENE_MAX_SECONDS) : base.seconds,
    script: typeof d.script === 'string' ? d.script.slice(0, SCRIPT_MAX) : '',
    captionSize: CAPTION_SIZES.includes(d.captionSize as MotionCaptionSize)
      ? (d.captionSize as MotionCaptionSize) : base.captionSize,
    captionPosition: CAPTION_POSITIONS.includes(d.captionPosition as MotionCaptionPosition)
      ? (d.captionPosition as MotionCaptionPosition) : base.captionPosition,
    captionBoxed: d.captionBoxed === true,
    captionColor: CAPTION_COLORS.includes(d.captionColor as MotionCaptionColor)
      ? (d.captionColor as MotionCaptionColor) : base.captionColor,
    captionOutline: CAPTION_OUTLINES.includes(d.captionOutline as MotionCaptionOutline)
      ? (d.captionOutline as MotionCaptionOutline) : base.captionOutline,
    captionShadow: CAPTION_SHADOWS.includes(d.captionShadow as MotionCaptionShadow)
      ? (d.captionShadow as MotionCaptionShadow) : base.captionShadow,
    captionBoxOpacity: CAPTION_BOX_OPACITIES.includes(d.captionBoxOpacity as MotionCaptionBoxOpacity)
      ? (d.captionBoxOpacity as MotionCaptionBoxOpacity) : base.captionBoxOpacity,
    captionLift: CAPTION_LIFTS.includes(d.captionLift as MotionCaptionLift)
      ? (d.captionLift as MotionCaptionLift) : base.captionLift,
    captionWidth: CAPTION_WIDTHS.includes(d.captionWidth as MotionCaptionWidth)
      ? (d.captionWidth as MotionCaptionWidth) : base.captionWidth,
    captionAlign: CAPTION_ALIGNS.includes(d.captionAlign as MotionCaptionAlign)
      ? (d.captionAlign as MotionCaptionAlign) : base.captionAlign,
    transition: TRANSITIONS.includes(d.transition as MotionTransition)
      ? (d.transition as MotionTransition) : base.transition,
    transitionSpeed: TRANSITION_SPEEDS.includes(d.transitionSpeed as MotionTransitionSpeed)
      ? (d.transitionSpeed as MotionTransitionSpeed) : base.transitionSpeed,
    logoSrc: isDurableSrc(d.logoSrc) ? d.logoSrc : '',
    logoPosition: LOGO_POSITIONS.includes(d.logoPosition as MotionLogoPosition)
      ? (d.logoPosition as MotionLogoPosition) : base.logoPosition,
    logoSize: LOGO_SIZES.includes(d.logoSize as MotionLogoSize)
      ? (d.logoSize as MotionLogoSize) : base.logoSize,
    logoOpacity: typeof d.logoOpacity === 'number' && Number.isFinite(d.logoOpacity)
      ? clamp(Math.round(d.logoOpacity), 10, 100) : base.logoOpacity,
    clipFade: CLIP_FADES.includes(d.clipFade as MotionClipFade)
      ? (d.clipFade as MotionClipFade) : base.clipFade,
    imageFit: IMAGE_FITS.includes(d.imageFit as MotionImageFit)
      ? (d.imageFit as MotionImageFit) : base.imageFit,
    cropFocus: CROP_FOCUSES.includes(d.cropFocus as MotionCropFocus)
      ? (d.cropFocus as MotionCropFocus) : base.cropFocus,
    motionIntensity: MOTION_INTENSITIES.includes(d.motionIntensity as MotionIntensity)
      ? (d.motionIntensity as MotionIntensity) : base.motionIntensity,
    frameRate: FRAME_RATES.includes(d.frameRate as MotionFrameRate)
      ? (d.frameRate as MotionFrameRate) : base.frameRate,
    colorGrade: COLOR_GRADES.includes(d.colorGrade as MotionColorGrade)
      ? (d.colorGrade as MotionColorGrade) : base.colorGrade,
    vignette: VIGNETTES.includes(d.vignette as MotionVignette)
      ? (d.vignette as MotionVignette) : base.vignette,
    grain: GRAINS.includes(d.grain as MotionGrain)
      ? (d.grain as MotionGrain) : base.grain,
    progressBar: PROGRESS_BARS.includes(d.progressBar as MotionProgressBar)
      ? (d.progressBar as MotionProgressBar) : base.progressBar,
    progressBarColor: PROGRESS_BAR_COLORS.includes(d.progressBarColor as MotionProgressBarColor)
      ? (d.progressBarColor as MotionProgressBarColor) : base.progressBarColor,
    frameBorder: FRAME_BORDERS.includes(d.frameBorder as MotionFrameBorder)
      ? (d.frameBorder as MotionFrameBorder) : base.frameBorder,
    flipHorizontal: d.flipHorizontal === true,
    imageRotation: IMAGE_ROTATIONS.includes(d.imageRotation as MotionImageRotation)
      ? (d.imageRotation as MotionImageRotation) : base.imageRotation,
    imageTone: IMAGE_TONES.includes(d.imageTone as MotionImageTone)
      ? (d.imageTone as MotionImageTone) : base.imageTone,
    imageSharpness: IMAGE_SHARPNESSES.includes(d.imageSharpness as MotionImageSharpness)
      ? (d.imageSharpness as MotionImageSharpness) : base.imageSharpness,
    imageDenoise: IMAGE_DENOISES.includes(d.imageDenoise as MotionImageDenoise)
      ? (d.imageDenoise as MotionImageDenoise) : base.imageDenoise,
    sceneCounter: d.sceneCounter === true,
    brandText: typeof d.brandText === 'string'
      ? d.brandText.replace(/\s+/g, ' ').trim().slice(0, BRAND_TEXT_MAX) : '',
    hookText: typeof d.hookText === 'string'
      ? d.hookText.replace(/\s+/g, ' ').trim().slice(0, HOOK_TEXT_MAX) : '',
    ctaText: typeof d.ctaText === 'string'
      ? d.ctaText.replace(/\s+/g, ' ').trim().slice(0, CTA_TEXT_MAX) : '',
  };
}

/** Validate anything read back from storage; corrupt data yields null. */
export function parseMotionDraft(raw: string | null): MotionDraft | null {
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  return parseStoredDraft(parsed);
}

function storedDraft(draft: MotionDraft): Record<string, unknown> {
  return {
    version: 1,
    scenes: draft.scenes.filter((s) => isDurableSrc(s.src)).slice(0, MOTION_SCENE_LIMIT),
    audioSrc: isDurableSrc(draft.audioSrc) ? draft.audioSrc : '',
    musicSrc: isDurableSrc(draft.musicSrc) ? draft.musicSrc : '',
    musicVolume: draft.musicVolume,
    voiceVolume: draft.voiceVolume,
    musicDucking: draft.musicDucking,
    voiceNormalize: draft.voiceNormalize,
    voiceSpeed: draft.voiceSpeed,
    voiceClarity: draft.voiceClarity,
    voiceTrimSilence: draft.voiceTrimSilence,
    voiceCompression: draft.voiceCompression,
    voiceDenoise: draft.voiceDenoise,
    voiceDeess: draft.voiceDeess,
    voiceWarmth: draft.voiceWarmth,
    voiceBody: draft.voiceBody,
    voiceBrightness: draft.voiceBrightness,
    voiceSoftness: draft.voiceSoftness,
    voiceGate: draft.voiceGate,
    voiceReverb: draft.voiceReverb,
    voicePitch: draft.voicePitch,
    voiceDelay: draft.voiceDelay,
    musicStart: draft.musicStart,
    musicSoftness: draft.musicSoftness,
    musicBass: draft.musicBass,
    musicMid: draft.musicMid,
    musicBrightness: draft.musicBrightness,
    musicWarmth: draft.musicWarmth,
    musicPresence: draft.musicPresence,
    musicBody: draft.musicBody,
    musicWidth: draft.musicWidth,
    musicFade: draft.musicFade,
    musicNormalize: draft.musicNormalize,
    musicCompression: draft.musicCompression,
    musicTempo: draft.musicTempo,
    musicPitch: draft.musicPitch,
    musicReverb: draft.musicReverb,
    musicDelay: draft.musicDelay,
    musicDuckingStrength: draft.musicDuckingStrength,
    audioFade: draft.audioFade,
    motion: draft.motion,
    ratio: draft.ratio,
    quality: draft.quality,
    seconds: draft.seconds,
    script: draft.script.slice(0, SCRIPT_MAX),
    captionSize: draft.captionSize,
    captionPosition: draft.captionPosition,
    captionBoxed: draft.captionBoxed,
    captionColor: draft.captionColor,
    captionOutline: draft.captionOutline,
    captionShadow: draft.captionShadow,
    captionBoxOpacity: draft.captionBoxOpacity,
    captionLift: draft.captionLift,
    captionWidth: draft.captionWidth,
    captionAlign: draft.captionAlign,
    transition: draft.transition,
    transitionSpeed: draft.transitionSpeed,
    logoSrc: isDurableSrc(draft.logoSrc) ? draft.logoSrc : '',
    logoPosition: draft.logoPosition,
    logoSize: draft.logoSize,
    logoOpacity: draft.logoOpacity,
    clipFade: draft.clipFade,
    imageFit: draft.imageFit,
    cropFocus: draft.cropFocus,
    motionIntensity: draft.motionIntensity,
    frameRate: draft.frameRate,
    colorGrade: draft.colorGrade,
    vignette: draft.vignette,
    grain: draft.grain,
    progressBar: draft.progressBar,
    progressBarColor: draft.progressBarColor,
    frameBorder: draft.frameBorder,
    flipHorizontal: draft.flipHorizontal,
    imageRotation: draft.imageRotation,
    imageTone: draft.imageTone,
    imageSharpness: draft.imageSharpness,
    imageDenoise: draft.imageDenoise,
    sceneCounter: draft.sceneCounter,
    brandText: draft.brandText.slice(0, BRAND_TEXT_MAX),
    hookText: draft.hookText.slice(0, HOOK_TEXT_MAX),
    ctaText: draft.ctaText.slice(0, CTA_TEXT_MAX),
  };
}

export function serializeMotionDraft(draft: MotionDraft): string {
  return JSON.stringify(storedDraft(draft));
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStorage = (): DraftStorage | undefined => {
  try { return globalThis.localStorage; } catch { return undefined; }
};

export function loadMotionDraft(storage: DraftStorage | undefined = defaultStorage()): MotionDraft {
  try {
    return parseMotionDraft(storage?.getItem(MOTION_DRAFT_KEY) ?? null) ?? emptyMotionDraft();
  } catch { return emptyMotionDraft(); }
}

export function saveMotionDraft(
  draft: MotionDraft, storage: DraftStorage | undefined = defaultStorage(),
): void {
  try { storage?.setItem(MOTION_DRAFT_KEY, serializeMotionDraft(draft)); } catch { /* quota/blocked: draft is best-effort */ }
}

export function clearMotionDraft(storage: DraftStorage | undefined = defaultStorage()): void {
  try { storage?.removeItem(MOTION_DRAFT_KEY); } catch { /* best effort */ }
}

/**
 * Named drafts: keep several shorts sequences on this device and reopen
 * any of them, instead of the single autosave being overwritten by the
 * next idea. Same storage and sanitization as the autosave; saving under
 * an existing name replaces that draft and moves it to the front.
 */
export interface NamedMotionDraft {
  name: string;
  savedAt: number;
  draft: MotionDraft;
}

export const MOTION_DRAFT_LIBRARY_KEY = 'cc.studio.motionDrafts.v1';
export const MOTION_DRAFT_LIBRARY_LIMIT = 20;
const DRAFT_NAME_MAX = 60;

export const normalizeDraftName = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').slice(0, DRAFT_NAME_MAX);

/** Validate the stored library; corrupt entries are dropped, not fatal. */
export function parseMotionDraftLibrary(raw: string | null): NamedMotionDraft[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const entries = (parsed as Record<string, unknown>).drafts;
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  const library: NamedMotionDraft[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const name = typeof e.name === 'string' ? normalizeDraftName(e.name) : '';
    const draft = parseStoredDraft(e.draft);
    if (!name || !draft || seen.has(name)) continue;
    seen.add(name);
    library.push({
      name,
      savedAt: typeof e.savedAt === 'number' && Number.isFinite(e.savedAt) ? e.savedAt : 0,
      draft,
    });
    if (library.length >= MOTION_DRAFT_LIBRARY_LIMIT) break;
  }
  return library;
}

export function loadMotionDraftLibrary(
  storage: DraftStorage | undefined = defaultStorage(),
): NamedMotionDraft[] {
  try {
    return parseMotionDraftLibrary(storage?.getItem(MOTION_DRAFT_LIBRARY_KEY) ?? null);
  } catch { return []; }
}

function persistLibrary(library: NamedMotionDraft[], storage: DraftStorage | undefined): void {
  try {
    storage?.setItem(MOTION_DRAFT_LIBRARY_KEY, JSON.stringify({
      version: 1,
      drafts: library.map((e) => ({ name: e.name, savedAt: e.savedAt, draft: storedDraft(e.draft) })),
    }));
  } catch { /* quota/blocked: drafts are best-effort */ }
}

/**
 * Save the current draft under a name (replacing a same-named draft).
 * Returns the updated library, or null when the name is unusable.
 */
export function saveNamedMotionDraft(
  name: string, draft: MotionDraft,
  storage: DraftStorage | undefined = defaultStorage(), now: number = Date.now(),
): NamedMotionDraft[] | null {
  const clean = normalizeDraftName(name);
  if (!clean) return null;
  const library = [
    { name: clean, savedAt: now, draft: parseStoredDraft(storedDraft(draft)) ?? emptyMotionDraft() },
    ...loadMotionDraftLibrary(storage).filter((e) => e.name !== clean),
  ].slice(0, MOTION_DRAFT_LIBRARY_LIMIT);
  persistLibrary(library, storage);
  return library;
}

export function deleteNamedMotionDraft(
  name: string, storage: DraftStorage | undefined = defaultStorage(),
): NamedMotionDraft[] {
  const clean = normalizeDraftName(name);
  const library = loadMotionDraftLibrary(storage).filter((e) => e.name !== clean);
  persistLibrary(library, storage);
  return library;
}

/**
 * Two-step saved-draft deletion (same pattern as scenes and the media
 * pool): the first click on a draft's delete button only arms
 * confirmation for that draft; clicking the same draft again deletes
 * it. Clicking a different draft's delete button moves the
 * confirmation there instead of deleting anything, so a stray click
 * never loses a saved draft. Library undo still covers a confirmed
 * delete.
 */
export function nextDraftDeleteConfirm(
  armedName: string | null, clickedName: string,
): { armedName: string | null; shouldDelete: boolean } {
  return armedName === clickedName
    ? { armedName: null, shouldDelete: true }
    : { armedName: clickedName, shouldDelete: false };
}

/**
 * Two-step draft clearing (same pattern as scene/draft deletion):
 * clearing wipes the whole current draft (scenes, captions, script,
 * audio/music picks, settings), so the first click only arms
 * confirmation and the second click clears. Draft undo still covers
 * a confirmed clear.
 */
export function nextClearDraftConfirm(
  armed: boolean,
): { armed: boolean; shouldClear: boolean } {
  return armed
    ? { armed: false, shouldClear: true }
    : { armed: true, shouldClear: false };
}

/**
 * Draft file export/import: move a shorts sequence between devices as a
 * small JSON file. The file carries scenes/captions/script/settings and
 * the /media/ paths of the picked files — NOT the image/audio bytes, so
 * on another device those files must exist in its media pool (same paths)
 * or the scenes simply will not render until re-picked. Imported files
 * are untrusted input: they go through the exact same sanitization as
 * storage (durable paths only, caps, known motions/ratios), and anything
 * that is not a recognizable draft file is rejected whole.
 */
export const MOTION_DRAFT_FILE_KIND = 'openchatcut.motion-draft';
export const MOTION_DRAFT_FILE_MAX_BYTES = 256 * 1024;

export interface ImportedMotionDraft {
  name: string;
  draft: MotionDraft;
}

export function exportMotionDraftFile(
  name: string, draft: MotionDraft, now: number = Date.now(),
): string {
  return JSON.stringify({
    kind: MOTION_DRAFT_FILE_KIND,
    version: 1,
    name: normalizeDraftName(name),
    exportedAt: now,
    draft: storedDraft(draft),
  }, null, 2);
}

/** Parse an imported draft file; unrecognized/corrupt content yields null. */
export function parseMotionDraftFile(raw: string | null): ImportedMotionDraft | null {
  if (!raw || raw.length > MOTION_DRAFT_FILE_MAX_BYTES) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (file.kind === MOTION_DRAFT_FILE_KIND) {
    if (file.version !== 1) return null;
    const draft = parseStoredDraft(file.draft);
    if (!draft) return null;
    return {
      name: typeof file.name === 'string' ? normalizeDraftName(file.name) : '',
      draft,
    };
  }
  if ('kind' in file) return null; // some other app's file, not a bare draft
  // A bare stored draft (the autosave shape) is accepted too, unnamed.
  const draft = parseStoredDraft(file);
  return draft ? { name: '', draft } : null;
}

/** Filesystem-safe download name; Arabic names stay Arabic. */
export function motionDraftFileName(name: string): string {
  const clean = normalizeDraftName(name)
    .replace(/[\\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return `${clean || 'openchatcut-draft'}.json`;
}

/**
 * Whole-library file: back up / move every named draft at once instead of
 * exporting one by one. Same paths-only caveat and sanitization as the
 * single-draft file. Import merges into this device's library: an imported
 * draft replaces a same-named local one, local drafts the file does not
 * mention are kept, and the library limit still applies (imported first).
 */
export const MOTION_DRAFT_LIBRARY_FILE_KIND = 'openchatcut.motion-draft-library';
export const MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES = 2 * 1024 * 1024;

export function exportMotionDraftLibraryFile(
  library: NamedMotionDraft[], now: number = Date.now(),
): string {
  return JSON.stringify({
    kind: MOTION_DRAFT_LIBRARY_FILE_KIND,
    version: 1,
    exportedAt: now,
    drafts: library.slice(0, MOTION_DRAFT_LIBRARY_LIMIT)
      .map((e) => ({ name: e.name, savedAt: e.savedAt, draft: storedDraft(e.draft) })),
  }, null, 2);
}

/** Parse a library file; not-a-library / corrupt / empty yields null. */
export function parseMotionDraftLibraryFile(raw: string | null): NamedMotionDraft[] | null {
  if (!raw || raw.length > MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (file.kind !== MOTION_DRAFT_LIBRARY_FILE_KIND || file.version !== 1) return null;
  const library = parseMotionDraftLibrary(raw);
  return library.length > 0 ? library : null;
}

/**
 * Merge imported drafts into this device's library (imported wins on a
 * name clash). Returns the updated library and how many imported drafts
 * survived the library limit.
 */
export function mergeMotionDraftLibrary(
  imported: NamedMotionDraft[],
  storage: DraftStorage | undefined = defaultStorage(),
): { library: NamedMotionDraft[]; importedCount: number } {
  const names = new Set(imported.map((e) => e.name));
  const library = [
    ...imported,
    ...loadMotionDraftLibrary(storage).filter((e) => !names.has(e.name)),
  ].slice(0, MOTION_DRAFT_LIBRARY_LIMIT);
  persistLibrary(library, storage);
  return {
    library,
    importedCount: library.filter((e) => names.has(e.name)).length,
  };
}

/**
 * Undo/redo for whole-draft replacement (clear, open a named draft,
 * import a draft file): those replace scenes/script/settings at once,
 * so the previous draft is kept until the current one changes any
 * other way. Validity is a deep equality check against the snapshot,
 * so a later manual edit disables undo instead of being clobbered.
 * A replacement that changes nothing creates no undo.
 */
export type MotionDraftUndoKind = 'clear' | 'open' | 'import';

export interface MotionDraftUndo {
  kind: MotionDraftUndoKind;
  before: MotionDraft;
  after: MotionDraft;
}

const sameDraft = (a: MotionDraft, b: MotionDraft): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export function createMotionDraftUndo(
  kind: MotionDraftUndoKind, before: MotionDraft, after: MotionDraft,
): MotionDraftUndo | null {
  return sameDraft(before, after) ? null : { kind, before, after };
}

/** The draft to restore on undo, or null when undo no longer applies. */
export function undoMotionDraft(
  current: MotionDraft, undo: MotionDraftUndo | null,
): MotionDraft | null {
  return undo && sameDraft(current, undo.after) ? undo.before : null;
}

/** The draft to reapply on redo, or null when redo no longer applies. */
export function redoMotionDraft(
  current: MotionDraft, undo: MotionDraftUndo | null,
): MotionDraft | null {
  return undo && sameDraft(current, undo.before) ? undo.after : null;
}

/**
 * Undo/redo for draft-library changes (delete a saved draft, save over
 * a same-named draft, import a whole library file): those rewrite the
 * on-device library at once, so the previous library is kept until it
 * changes any other way. Validity is a deep equality check against the
 * snapshot, so a later library change disables undo instead of being
 * clobbered. A change that alters nothing creates no undo. Restoring
 * goes through the same sanitization as storage before persisting.
 */
export type MotionDraftLibraryUndoKind = 'delete' | 'save' | 'library-import';

export interface MotionDraftLibraryUndo {
  kind: MotionDraftLibraryUndoKind;
  name: string;
  before: NamedMotionDraft[];
  after: NamedMotionDraft[];
}

const sameLibrary = (a: NamedMotionDraft[], b: NamedMotionDraft[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export function createMotionDraftLibraryUndo(
  kind: MotionDraftLibraryUndoKind, name: string,
  before: NamedMotionDraft[], after: NamedMotionDraft[],
): MotionDraftLibraryUndo | null {
  return sameLibrary(before, after) ? null : { kind, name, before, after };
}

/** The library to restore on undo, or null when undo no longer applies. */
export function undoMotionDraftLibrary(
  current: NamedMotionDraft[], undo: MotionDraftLibraryUndo | null,
): NamedMotionDraft[] | null {
  return undo && sameLibrary(current, undo.after) ? undo.before : null;
}

/** The library to reapply on redo, or null when redo no longer applies. */
export function redoMotionDraftLibrary(
  current: NamedMotionDraft[], undo: MotionDraftLibraryUndo | null,
): NamedMotionDraft[] | null {
  return undo && sameLibrary(current, undo.before) ? undo.after : null;
}

/** Persist a restored library (sanitized like storage) and return it. */
export function restoreMotionDraftLibrary(
  library: NamedMotionDraft[],
  storage: DraftStorage | undefined = defaultStorage(),
): NamedMotionDraft[] {
  const clean = parseMotionDraftLibrary(JSON.stringify({
    version: 1,
    drafts: library.map((e) => ({ name: e.name, savedAt: e.savedAt, draft: storedDraft(e.draft) })),
  }));
  persistLibrary(clean, storage);
  return clean;
}

/**
 * Multi-step undo/redo histories over whole-draft replacements and
 * library changes (capped), mirroring the bulk scene history. `past`
 * and `future` are stacks whose last entry is the next undo/redo.
 * The same deep-equality check applies per step: undo only while the
 * current draft/library is exactly the top entry's result, redo only
 * while it is exactly its original — a manual edit in between disables
 * both, so history never clobbers later work. Applying a new change
 * clears the redo stack, and a change whose starting point is not the
 * previous entry's result (manual edits happened in between) drops the
 * now-unreachable older entries instead of offering undo steps that
 * cannot apply. A change that alters nothing leaves history untouched.
 */
export const MOTION_DRAFT_HISTORY_LIMIT = 20;

export interface MotionDraftHistory {
  past: MotionDraftUndo[];
  future: MotionDraftUndo[];
}

export const emptyMotionDraftHistory: MotionDraftHistory = { past: [], future: [] };

export function pushMotionDraftHistory(
  history: MotionDraftHistory, kind: MotionDraftUndoKind,
  before: MotionDraft, after: MotionDraft,
): MotionDraftHistory {
  const entry = createMotionDraftUndo(kind, before, after);
  if (!entry) return history;
  const top = history.past[history.past.length - 1];
  const past = top && sameDraft(top.after, before) ? [...history.past, entry] : [entry];
  return { past: past.slice(-MOTION_DRAFT_HISTORY_LIMIT), future: [] };
}

export interface MotionDraftHistoryStep {
  draft: MotionDraft;
  history: MotionDraftHistory;
  kind: MotionDraftUndoKind;
}

export function undoMotionDraftHistory(
  current: MotionDraft, history: MotionDraftHistory,
): MotionDraftHistoryStep | null {
  const entry = history.past[history.past.length - 1];
  if (!entry || !sameDraft(current, entry.after)) return null;
  return {
    draft: entry.before,
    history: { past: history.past.slice(0, -1), future: [...history.future, entry] },
    kind: entry.kind,
  };
}

export function redoMotionDraftHistory(
  current: MotionDraft, history: MotionDraftHistory,
): MotionDraftHistoryStep | null {
  const entry = history.future[history.future.length - 1];
  if (!entry || !sameDraft(current, entry.before)) return null;
  return {
    draft: entry.after,
    history: { past: [...history.past, entry], future: history.future.slice(0, -1) },
    kind: entry.kind,
  };
}

export interface MotionDraftLibraryHistory {
  past: MotionDraftLibraryUndo[];
  future: MotionDraftLibraryUndo[];
}

export const emptyMotionDraftLibraryHistory: MotionDraftLibraryHistory =
  { past: [], future: [] };

export function pushMotionDraftLibraryHistory(
  history: MotionDraftLibraryHistory, kind: MotionDraftLibraryUndoKind,
  name: string, before: NamedMotionDraft[], after: NamedMotionDraft[],
): MotionDraftLibraryHistory {
  const entry = createMotionDraftLibraryUndo(kind, name, before, after);
  if (!entry) return history;
  const top = history.past[history.past.length - 1];
  const past = top && sameLibrary(top.after, before) ? [...history.past, entry] : [entry];
  return { past: past.slice(-MOTION_DRAFT_HISTORY_LIMIT), future: [] };
}

export interface MotionDraftLibraryHistoryStep {
  library: NamedMotionDraft[];
  history: MotionDraftLibraryHistory;
  kind: MotionDraftLibraryUndoKind;
  name: string;
}

export function undoMotionDraftLibraryHistory(
  current: NamedMotionDraft[], history: MotionDraftLibraryHistory,
): MotionDraftLibraryHistoryStep | null {
  const entry = history.past[history.past.length - 1];
  if (!entry || !sameLibrary(current, entry.after)) return null;
  return {
    library: entry.before,
    history: { past: history.past.slice(0, -1), future: [...history.future, entry] },
    kind: entry.kind,
    name: entry.name,
  };
}

export function redoMotionDraftLibraryHistory(
  current: NamedMotionDraft[], history: MotionDraftLibraryHistory,
): MotionDraftLibraryHistoryStep | null {
  const entry = history.future[history.future.length - 1];
  if (!entry || !sameLibrary(current, entry.before)) return null;
  return {
    library: entry.after,
    history: { past: [...history.past, entry], future: history.future.slice(0, -1) },
    kind: entry.kind,
    name: entry.name,
  };
}
