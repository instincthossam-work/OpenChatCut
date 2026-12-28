import type { MediaAsset, TimelineState } from '../editor/types';

export type MotionKind = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down' | 'static';
export type MotionRatio = '16:9' | '9:16' | '1:1' | '4:5';
/** Output resolution: standard 720p-class or high 1080p-class (1080x1920 shorts). */
export type MotionQuality = 'standard' | 'high';
/** Burned-caption look: size, vertical position, boxed background. */
export type MotionCaptionSize = 'small' | 'medium' | 'large';
export type MotionCaptionPosition = 'bottom' | 'middle' | 'top';
export type MotionCaptionColor = 'white' | 'yellow' | 'orange' | 'navy';
/** Burned-caption outline strength (normal = the original outline). */
export type MotionCaptionOutline = 'light' | 'normal' | 'strong';
/** Burned-caption drop shadow (none = the original, no shadow). */
export type MotionCaptionShadow = 'none' | 'light' | 'strong';
/** Boxed-caption background opacity (solid = the original opaque box;
 * only applies with captionBoxed). */
export type MotionCaptionBoxOpacity = 'solid' | 'semi' | 'faint';
/** Caption distance from top/bottom edge (normal = original 9% of
 * height; raised/high clear platform UI; middle ignores it). */
export type MotionCaptionLift = 'normal' | 'raised' | 'high';
export type MotionCaptionWidth = 'normal' | 'narrow' | 'wide';
/** Caption horizontal alignment (center = original; right = Arabic
 * reading start, left = clear of the platform side buttons). */
export type MotionCaptionAlign = 'center' | 'right' | 'left';
/** How scenes join; same overlap/timing for every kind. */
export type MotionTransition = 'fade' | 'fadeblack' | 'fadewhite' | 'slideleft';
/** How long scenes overlap while joining (fast 0.2s / normal 0.5s / slow 0.8s). */
export type MotionTransitionSpeed = 'fast' | 'normal' | 'slow';
/** Brand logo/watermark corner + size (width fraction of the frame). */
export type MotionLogoPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type MotionLogoSize = 'small' | 'medium' | 'large';
/** Whole-clip fade in/out (none = hard start/end, the original). */
export type MotionClipFade = 'none' | 'black' | 'white';
/** Still fitting when its aspect differs from the frame: crop (cover,
 * original), blur (whole image over blurred copy), bars (over black). */
export type MotionImageFit = 'crop' | 'blur' | 'bars';
/** Which part survives the cover crop (crop fit only; center = original). */
export type MotionCropFocus = 'center' | 'top' | 'bottom' | 'left' | 'right';
/** Camera-move strength for all scenes (normal = the original move). */
export type MotionIntensity = 'subtle' | 'normal' | 'strong';
/** Output frame rate: 24 cinematic / 30 default / 60 smooth. */
export type MotionFrameRate = 24 | 30 | 60;
/** Colour-grade preset for the stills (none = original colours). */
export type MotionColorGrade = 'none' | 'vivid' | 'warm' | 'cool' | 'mono';
/** Edge-darkening vignette for the stills (none = flat frame). */
export type MotionVignette = 'none' | 'light' | 'strong';
/** Film grain for the stills (none = clean frame). */
export type MotionGrain = 'none' | 'light' | 'strong';
/** Playback progress bar on the finished clip (none = no bar). */
export type MotionProgressBar = 'none' | 'bottom' | 'top';
/** Progress-bar colour (orange = the original bar). */
export type MotionProgressBarColor = 'orange' | 'navy' | 'white' | 'yellow';
/** Brand frame border around the finished clip (none = no border). */
export type MotionFrameBorder = 'none' | 'orange' | 'navy' | 'white';
/** Clockwise rotation for sideways phone stills (0 = as shot). */
export type MotionImageRotation = 0 | 90 | 180 | 270;
/** Brightness/contrast fix for the stills (none = as shot). */
export type MotionImageTone = 'none' | 'brighter' | 'darker' | 'contrast';
/** Sharpening for soft/blurry stills (none = as shot). */
export type MotionImageSharpness = 'none' | 'light' | 'strong';
/** Denoising for noisy stills (none = as shot). */
export type MotionImageDenoise = 'none' | 'light' | 'strong';
/** Voice playback speed (normal = as recorded; pitch preserved). */
export type MotionVoiceSpeed = 'slow' | 'normal' | 'fast' | 'faster';
/** Voice clarity cleanup (off = as recorded; strong adds denoise). */
export type MotionVoiceClarity = 'off' | 'light' | 'strong';
/** Voice compression (off = as recorded; evens loud/quiet swings). */
export type MotionVoiceCompression = 'off' | 'light' | 'strong';
/** Voice denoise (off = as recorded; cuts fan/room background noise). */
export type MotionVoiceDenoise = 'off' | 'light' | 'strong';
/** Voice de-ess (off = as recorded; tames harsh s/sh sibilance). */
export type MotionVoiceDeess = 'off' | 'light' | 'strong';
/** Voice warmth (off = as recorded; bass shelf adds low-end body). */
export type MotionVoiceWarmth = 'off' | 'light' | 'strong';
/** Voice body (off = as recorded; 400Hz lift fills a hollow voice). */
export type MotionVoiceBody = 'off' | 'light' | 'strong';
/** Voice brightness (off = as recorded; 8kHz treble shelf adds air to a dull voice). */
export type MotionVoiceBrightness = 'off' | 'light' | 'strong';
/** Voice softness (off = as recorded; lowpass dulls a harsh top end). */
export type MotionVoiceSoftness = 'off' | 'light' | 'strong';
/** Voice noise gate (off = as recorded; ducks room noise in pauses). */
export type MotionVoiceGate = 'off' | 'light' | 'strong';
/** Voice reverb (off = as recorded; small-room space for dry narration). */
export type MotionVoiceReverb = 'off' | 'light' | 'strong';
/** Voice pitch (off = as recorded; length unchanged). */
export type MotionVoicePitch = 'off' | 'lower' | 'deep' | 'higher';
/** Voice start delay (none = starts with the clip; hook lands first). */
export type MotionVoiceDelay = 'none' | 'half' | 'one' | 'two';
/** Music start (start = from the beginning; skip* jumps past the intro). */
export type MotionMusicStart = 'start' | 'skip5' | 'skip15' | 'skip30';
/** Music softness (off = as recorded; lowpass dulls the harsh top end). */
export type MotionMusicSoftness = 'off' | 'light' | 'strong';
/** Music bass cut (off = as recorded; highpass thins the heavy low end). */
export type MotionMusicBass = 'off' | 'light' | 'strong';
/** Music voice space (off = as recorded; mid dip leaves room for narration). */
export type MotionMusicMid = 'off' | 'light' | 'strong';
/** Music brightness (off = as recorded; treble shelf lifts a dull bed). */
export type MotionMusicBrightness = 'off' | 'light' | 'strong';
/** Music warmth (off = as recorded; bass shelf lifts a thin bed). */
export type MotionMusicWarmth = 'off' | 'light' | 'strong';
/** Music presence (off = as recorded; 2.5kHz lift brings a buried bed forward). */
export type MotionMusicPresence = 'off' | 'light' | 'strong';
/** Music body (off = as recorded; 400Hz lift fills a hollow bed). */
export type MotionMusicBody = 'off' | 'light' | 'strong';
/** Music stereo width (off = as recorded; crossfeed narrows a wide bed). */
export type MotionMusicWidth = 'off' | 'light' | 'strong';
/** Music fade (normal = original 1s; none = hard start/stop). */
export type MotionMusicFade = 'none' | 'short' | 'normal' | 'long';
/** Music compression (off = as recorded; evens quiet/loud swings). */
export type MotionMusicCompression = 'off' | 'light' | 'strong';
/** Music tempo (normal = as recorded; atempo, pitch unchanged). */
export type MotionMusicTempo = 'slower' | 'normal' | 'faster' | 'fastest';
/** Music pitch (off = as recorded; length and tempo unchanged). */
export type MotionMusicPitch = 'off' | 'lower' | 'deep' | 'higher';
/** Music reverb (off = as recorded; light/strong room echo). */
export type MotionMusicReverb = 'off' | 'light' | 'strong';
/** Music start delay (none = starts with the clip). */
export type MotionMusicDelay = 'none' | 'half' | 'one' | 'two';
/** Music ducking strength (normal = original fixed sidechain). */
export type MotionMusicDuckingStrength = 'light' | 'normal' | 'strong';

export interface MotionScene {
  /** /media/uploads/<name> still image from the media pool. */
  src: string;
  motion?: MotionKind;
  /** Seconds for this scene; falls back to the request-wide default. */
  durationSeconds?: number;
  /** Optional caption burned onto this scene. */
  caption?: string;
}

export interface SubmitMotionVideoArgs {
  /** Single still image (shorthand for a one-scene sequence). */
  src?: string;
  /** Ordered scenes; each gets a camera move, joined by crossfades. */
  scenes?: MotionScene[];
  /** Optional voice/music track from the pool, fitted to the clip length. */
  audioSrc?: string;
  /** Optional background music: looped, faded, mixed under the voice. */
  musicSrc?: string;
  /** Background-music gain 0–1 (server default 0.15). */
  musicVolume?: number;
  /** Voice gain 0–1.5 (1 = as recorded; boosts quiet TTS). */
  voiceVolume?: number;
  /** Duck the music under the voice automatically (sidechain). */
  musicDucking?: boolean;
  /** Even out voice loudness automatically (loudnorm). */
  voiceNormalize?: boolean;
  /** Voice playback speed preset (normal = as recorded). */
  voiceSpeed?: MotionVoiceSpeed;
  /** Voice clarity preset (off = as recorded). */
  voiceClarity?: MotionVoiceClarity;
  /** Trim silence off both ends of the voice. */
  voiceTrimSilence?: boolean;
  /** Voice compression preset (off = as recorded). */
  voiceCompression?: MotionVoiceCompression;
  /** Voice denoise preset (off = as recorded). */
  voiceDenoise?: MotionVoiceDenoise;
  /** Voice de-ess preset (off = as recorded). */
  voiceDeess?: MotionVoiceDeess;
  /** Voice warmth preset (off = as recorded). */
  voiceWarmth?: MotionVoiceWarmth;
  voiceBody?: MotionVoiceBody;
  voiceBrightness?: MotionVoiceBrightness;
  voiceSoftness?: MotionVoiceSoftness;
  /** Voice noise-gate preset (off = as recorded). */
  voiceGate?: MotionVoiceGate;
  /** Voice reverb preset (off = as recorded). */
  voiceReverb?: MotionVoiceReverb;
  /** Voice pitch preset (off = as recorded). */
  voicePitch?: MotionVoicePitch;
  /** Voice start delay preset (none = starts with the clip). */
  voiceDelay?: MotionVoiceDelay;
  /** Music start preset (start = from the track beginning). */
  musicStart?: MotionMusicStart;
  /** Music softness preset (off = as recorded). */
  musicSoftness?: MotionMusicSoftness;
  /** Music bass-cut preset (off = as recorded). */
  musicBass?: MotionMusicBass;
  /** Music voice-space preset (off = as recorded). */
  musicMid?: MotionMusicMid;
  musicBrightness?: MotionMusicBrightness;
  musicWarmth?: MotionMusicWarmth;
  musicPresence?: MotionMusicPresence;
  musicBody?: MotionMusicBody;
  /** Music stereo-width preset (off = as recorded). */
  musicWidth?: MotionMusicWidth;
  /** Music fade preset (normal = original 1s fade). */
  musicFade?: MotionMusicFade;
  /** Even out music loudness automatically (loudnorm). */
  musicNormalize?: boolean;
  /** Music compression preset (off = as recorded). */
  musicCompression?: MotionMusicCompression;
  /** Music tempo preset (normal = as recorded). */
  musicTempo?: MotionMusicTempo;
  /** Music pitch preset (off = as recorded). */
  musicPitch?: MotionMusicPitch;
  /** Music reverb preset (off = as recorded). */
  musicReverb?: MotionMusicReverb;
  /** Music start-delay preset (none = starts with the clip). */
  musicDelay?: MotionMusicDelay;
  /** How far music drops under voice when ducking (default normal). */
  musicDuckingStrength?: MotionMusicDuckingStrength;
  /** Fade the finished audio mix in/out at the clip edges. */
  audioFade?: boolean;
  name?: string;
  /** Seconds per scene. */
  durationSeconds?: number;
  motion?: MotionKind;
  ratio?: MotionRatio;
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
  /** Optional brand logo image from the pool, overlaid on every frame. */
  logoSrc?: string;
  logoPosition?: MotionLogoPosition;
  logoSize?: MotionLogoSize;
  /** Logo opacity 0–1 (lower = watermark). */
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
  /** Mirror the stills horizontally (selfie fix). */
  flipHorizontal?: boolean;
  /** Clockwise rotation for sideways stills (0 = as shot). */
  imageRotation?: MotionImageRotation;
  /** Brightness/contrast fix for the stills (none = as shot). */
  imageTone?: MotionImageTone;
  /** Sharpening for soft/blurry stills (none = as shot). */
  imageSharpness?: MotionImageSharpness;
  /** Denoising for noisy stills (none = as shot). */
  imageDenoise?: MotionImageDenoise;
  /** Burn a scene counter (e.g. 2/5) at the top left. */
  sceneCounter?: boolean;
  /** Brand text burned top-center for the whole clip (e.g. @handle). */
  brandText?: string;
  /** Big hook title burned center-screen over the first scene only. */
  hookText?: string;
  /** Call-to-action burned over the last scene only. */
  ctaText?: string;
}

const newId = () => crypto.randomUUID?.() ?? `generated_${Date.now()}_${Math.random().toString(36).slice(2)}`;

/**
 * Free local motion video: the server renders a camera-move clip from one
 * or more still images (plus an optional voice/music track and per-scene
 * burned captions) with ffmpeg
 * (POST /generate/motion-video). No provider call, no spend. Returns a
 * media-pool-ready video asset.
 */
export async function submitMotionVideo(
  args: SubmitMotionVideoArgs,
  state: TimelineState,
): Promise<MediaAsset> {
  const scenes = args.scenes?.length ? args.scenes : args.src ? [{ src: args.src }] : [];
  if (scenes.length === 0) throw new Error('motion video needs at least one image');
  const response = await fetch('/generate/motion-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scenes,
      audioSrc: args.audioSrc || undefined,
      musicSrc: args.musicSrc || undefined,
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
      durationSeconds: args.durationSeconds ?? 5,
      motion: args.motion ?? 'zoom-in',
      ratio: args.ratio ?? '9:16',
      quality: args.quality,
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
      transition: args.transition,
      transitionSpeed: args.transitionSpeed,
      logoSrc: args.logoSrc || undefined,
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
      sceneCounter: args.sceneCounter,
      brandText: args.brandText?.trim() || undefined,
      hookText: args.hookText?.trim() || undefined,
      ctaText: args.ctaText?.trim() || undefined,
    }),
  });
  const result = await response.json().catch(() => ({})) as {
    path?: string; durationSeconds?: number; error?: string;
  };
  if (!response.ok || !result.path) {
    throw new Error(result.error ?? `motion video failed (${response.status})`);
  }
  const seconds = result.durationSeconds ?? args.durationSeconds ?? 5;
  return {
    id: newId(),
    name: args.name?.trim() || 'Motion video',
    kind: 'video',
    src: result.path,
    durationInFrames: Math.max(1, Math.round(seconds * state.fps)),
  };
}

/** Every output ratio the motion studio can render, factory order:
 * shorts first, then feed, square, wide. */
export const MOTION_ALL_RATIOS: readonly MotionRatio[] = ['9:16', '4:5', '1:1', '16:9'];

export interface MotionVariantFailure {
  ratio: MotionRatio;
  error: string;
}

export interface MotionVariantsResult {
  assets: MediaAsset[];
  failures: MotionVariantFailure[];
}

/**
 * Render the same motion draft in every ratio, one after another
 * (the local ffmpeg render is the bottleneck; parallel renders would
 * fight for the same CPU). Each asset is named with its ratio so the
 * pool stays readable. A failed ratio does not lose the ones that
 * already rendered: it is reported in failures and the rest continue.
 */
export async function submitMotionVideoVariants(
  args: SubmitMotionVideoArgs,
  state: TimelineState,
  onProgress?: (ratio: MotionRatio, index: number, total: number) => void,
): Promise<MotionVariantsResult> {
  const assets: MediaAsset[] = [];
  const failures: MotionVariantFailure[] = [];
  for (const [index, ratio] of MOTION_ALL_RATIOS.entries()) {
    onProgress?.(ratio, index, MOTION_ALL_RATIOS.length);
    try {
      assets.push(await submitMotionVideo({
        ...args,
        ratio,
        name: `${args.name?.trim() || 'Motion video'} ${ratio}`,
      }, state));
    } catch (error) {
      failures.push({
        ratio,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { assets, failures };
}
