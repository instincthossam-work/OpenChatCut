import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CINEMA_PRESETS, MARKETING_PRESETS, applyCinemaPresets, applyMarketingPresets,
  badgeFor, defaultStudioEntry, studioEntries, type StudioEntry, type StudioKind,
} from '../../shared/studio-catalog';
import type { MediaAsset, TimelineState } from '../editor/types';
import { postImageGeneration, requestImage } from '../generate/image';
import type { MobileUploadRecord } from '../media/mobileUploadApi';
import { submitVideo } from '../generate/video';
import { submitVoice } from '../generate/voice';
import { submitMusic } from '../generate/music';
import {
  submitMotionVideo, submitMotionVideoVariants, type MotionCaptionColor, type MotionCaptionOutline, type MotionCaptionBoxOpacity, type MotionCaptionAlign, type MotionCaptionLift, type MotionCaptionWidth, type MotionCaptionPosition, type MotionCaptionShadow,
  type MotionClipFade, type MotionColorGrade, type MotionCropFocus, type MotionFrameRate, type MotionGrain, type MotionImageFit, type MotionFrameBorder, type MotionProgressBar, type MotionProgressBarColor, type MotionVignette,
  type MotionImageDenoise, type MotionImageRotation, type MotionImageSharpness, type MotionImageTone, type MotionIntensity,
  type MotionLogoPosition, type MotionLogoSize, type MotionMusicBass, type MotionMusicCompression, type MotionMusicFade, type MotionMusicTempo, type MotionMusicPitch, type MotionMusicReverb, type MotionMusicDelay, type MotionMusicDuckingStrength, type MotionMusicMid, type MotionMusicBrightness, type MotionMusicWarmth, type MotionMusicPresence, type MotionMusicBody, type MotionMusicSoftness, type MotionMusicWidth, type MotionMusicStart, type MotionTransition, type MotionVoiceClarity, type MotionVoiceCompression, type MotionVoiceDeess, type MotionVoiceDelay, type MotionVoiceWarmth, type MotionVoiceBody, type MotionVoiceBrightness, type MotionVoiceSoftness, type MotionVoiceGate, type MotionVoiceReverb, type MotionVoicePitch, type MotionVoiceDenoise, type MotionVoiceSpeed,
  type MotionTransitionSpeed,
  type MotionCaptionSize, type MotionQuality,
  type MotionKind, type MotionRatio,
} from '../generate/motion';
import {
  MOTION_SCENE_LIMIT, addScene,
  distributeScript as spreadScript, duplicateScene, emptyMotionBulkHistory,
  fitScenesToAudio, motionCrossfadeSeconds, motionDraftTotal, moveScene, pushMotionBulkHistory,
  nextSceneDeleteConfirm, redoMotionBulkHistory, removeScene, undoMotionBulkHistory, updateScene,
  type MotionBulkHistory, type MotionBulkKind, type MotionSceneDraft,
} from '../generate/motion-scenes';
import {
  MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES, clearMotionDraft, deleteNamedMotionDraft,
  nextClearDraftConfirm, nextDraftDeleteConfirm,
  emptyMotionDraft, emptyMotionDraftHistory, emptyMotionDraftLibraryHistory,
  exportMotionDraftFile, exportMotionDraftLibraryFile,
  loadMotionDraft,
  loadMotionDraftLibrary, mergeMotionDraftLibrary, motionDraftFileName,
  parseMotionDraftFile, parseMotionDraftLibraryFile,
  pushMotionDraftHistory, pushMotionDraftLibraryHistory,
  redoMotionDraftHistory, redoMotionDraftLibraryHistory,
  restoreMotionDraftLibrary,
  saveMotionDraft, saveNamedMotionDraft,
  undoMotionDraftHistory, undoMotionDraftLibraryHistory,
  type MotionDraft, type MotionDraftHistory,
  type MotionDraftLibraryHistory, type MotionDraftLibraryUndoKind,
  type MotionDraftUndoKind,
  type NamedMotionDraft,
} from '../generate/motion-draft';
import {
  MOTION_SRT_FILE_MAX_BYTES, applyMotionSrt, buildMotionSrt, buildMotionVtt,
  hasMotionCaptions,
  type MotionSrtImport,
} from '../generate/motion-srt';
import { isolateLtr } from '../i18n/bidi';
import { tCount } from '../i18n/count';
import {
  pickStudioHistory, resolveStudioHistoryShortcut, touchStudioHistoryOrder,
  type StudioHistoryId,
} from '../generate/studio-history-shortcut';
import {
  captionPreviewStyle, logoPreviewStyle, pickCaptionPreviewText,
  resolveCaptionPreviewSceneIndex,
  stepCaptionPreviewSceneIndex,
} from '../generate/caption-preview';
import { displayGenerationError } from '../generate/generationError';
import { getLocale, useT } from '../i18n/locale';

// Sharpen approximation for the caption preview: an inline SVG
// feConvolveMatrix (CSS has no sharpen function), mirroring the
// render's luma unsharp strengths.
const sharpenPreviewFilter = (kernel: string) =>
  `url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter%20id='s'%3E%3CfeConvolveMatrix%20order='3'%20kernelMatrix='${kernel.replace(/ /g, '%20')}'/%3E%3C/filter%3E%3C/svg%3E#s")`;
const IMAGE_SHARPNESS_PREVIEW_FILTERS: Record<MotionImageSharpness, string> = {
  none: '',
  light: sharpenPreviewFilter('0 -0.5 0 -0.5 3 -0.5 0 -0.5 0'),
  strong: sharpenPreviewFilter('0 -1 0 -1 5 -1 0 -1 0'),
};

const KINDS: { kind: StudioKind; labelKey: string }[] = [
  { kind: 'image', labelKey: '图片' },
  { kind: 'video', labelKey: '视频' },
  { kind: 'voice', labelKey: '音频' },
  { kind: 'music', labelKey: '音乐' },
];

/**
 * Studio shell (phase 1): unified catalog over existing providers with
 * source/cost badges. Paid API entries stay hidden until explicitly enabled.
 * Results flow back through the existing generate paths into the media pool.
 */
export function StudioPanel({ state, onAssets, onImportGenerated }: {
  state?: TimelineState;
  onAssets?: (assets: MediaAsset[]) => void;
  onImportGenerated?: (record: MobileUploadRecord) => Promise<void>;
}) {
  const t = useT();
  const [kind, setKind] = useState<StudioKind>('image');
  const [paidEnabled, setPaidEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(() => defaultStudioEntry('image')?.id);
  const [prompt, setPrompt] = useState('');
  const [presets, setPresets] = useState<string[]>([]);
  // Motion sequence autosaves to this device and restores on reopen, so
  // closing the panel/app never loses a half-built shorts draft.
  const [initialDraft] = useState(loadMotionDraft);
  const [motionScenes, setMotionScenes] = useState<MotionSceneDraft[]>(initialDraft.scenes);
  // Two-step scene deletion: first click arms confirmation for that
  // scene (button turns into "confirm delete"), second click deletes.
  // The armed state expires on its own so it never lingers armed.
  const [confirmDeleteSceneId, setConfirmDeleteSceneId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmDeleteSceneId) return;
    const timer = setTimeout(() => setConfirmDeleteSceneId(null), 5000);
    return () => clearTimeout(timer);
  }, [confirmDeleteSceneId]);
  // Same two-step guard for deleting a saved draft from the library.
  const [confirmDeleteDraftName, setConfirmDeleteDraftName] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmDeleteDraftName) return;
    const timer = setTimeout(() => setConfirmDeleteDraftName(null), 5000);
    return () => clearTimeout(timer);
  }, [confirmDeleteDraftName]);
  // Same two-step guard for clearing the whole current draft.
  const [confirmClearDraft, setConfirmClearDraft] = useState(false);
  useEffect(() => {
    if (!confirmClearDraft) return;
    const timer = setTimeout(() => setConfirmClearDraft(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClearDraft]);
  const [motionAudio, setMotionAudio] = useState(initialDraft.audioSrc);
  const [motionMusic, setMotionMusic] = useState(initialDraft.musicSrc);
  const [motionMusicVolume, setMotionMusicVolume] = useState(initialDraft.musicVolume);
  const [motionVoiceVolume, setMotionVoiceVolume] = useState(initialDraft.voiceVolume);
  const [musicDucking, setMusicDucking] = useState(initialDraft.musicDucking);
  const [voiceNormalize, setVoiceNormalize] = useState(initialDraft.voiceNormalize);
  const [voiceSpeed, setVoiceSpeed] =
    useState<MotionVoiceSpeed>(initialDraft.voiceSpeed);
  const [voiceClarity, setVoiceClarity] =
    useState<MotionVoiceClarity>(initialDraft.voiceClarity);
  const [voiceTrimSilence, setVoiceTrimSilence] =
    useState(initialDraft.voiceTrimSilence);
  const [voiceCompression, setVoiceCompression] =
    useState<MotionVoiceCompression>(initialDraft.voiceCompression);
  const [voiceDenoise, setVoiceDenoise] =
    useState<MotionVoiceDenoise>(initialDraft.voiceDenoise);
  const [voiceDeess, setVoiceDeess] =
    useState<MotionVoiceDeess>(initialDraft.voiceDeess);
  const [voiceWarmth, setVoiceWarmth] =
    useState<MotionVoiceWarmth>(initialDraft.voiceWarmth);
  const [voiceBody, setVoiceBody] =
    useState<MotionVoiceBody>(initialDraft.voiceBody);
  const [voiceBrightness, setVoiceBrightness] =
    useState<MotionVoiceBrightness>(initialDraft.voiceBrightness);
  const [voiceSoftness, setVoiceSoftness] =
    useState<MotionVoiceSoftness>(initialDraft.voiceSoftness);
  const [voiceGate, setVoiceGate] =
    useState<MotionVoiceGate>(initialDraft.voiceGate);
  const [voiceReverb, setVoiceReverb] =
    useState<MotionVoiceReverb>(initialDraft.voiceReverb);
  const [voicePitch, setVoicePitch] =
    useState<MotionVoicePitch>(initialDraft.voicePitch);
  const [voiceDelay, setVoiceDelay] =
    useState<MotionVoiceDelay>(initialDraft.voiceDelay);
  const [musicStart, setMusicStart] =
    useState<MotionMusicStart>(initialDraft.musicStart);
  const [musicSoftness, setMusicSoftness] =
    useState<MotionMusicSoftness>(initialDraft.musicSoftness);
  const [musicBass, setMusicBass] =
    useState<MotionMusicBass>(initialDraft.musicBass);
  const [musicMid, setMusicMid] =
    useState<MotionMusicMid>(initialDraft.musicMid);
  const [musicBrightness, setMusicBrightness] =
    useState<MotionMusicBrightness>(initialDraft.musicBrightness);
  const [musicWarmth, setMusicWarmth] =
    useState<MotionMusicWarmth>(initialDraft.musicWarmth);
  const [musicPresence, setMusicPresence] =
    useState<MotionMusicPresence>(initialDraft.musicPresence);
  const [musicBody, setMusicBody] =
    useState<MotionMusicBody>(initialDraft.musicBody);
  const [musicWidth, setMusicWidth] =
    useState<MotionMusicWidth>(initialDraft.musicWidth);
  const [musicFade, setMusicFade] =
    useState<MotionMusicFade>(initialDraft.musicFade);
  const [musicNormalize, setMusicNormalize] = useState(initialDraft.musicNormalize);
  const [musicCompression, setMusicCompression] =
    useState<MotionMusicCompression>(initialDraft.musicCompression);
  const [musicTempo, setMusicTempo] =
    useState<MotionMusicTempo>(initialDraft.musicTempo);
  const [musicPitch, setMusicPitch] =
    useState<MotionMusicPitch>(initialDraft.musicPitch);
  const [musicReverb, setMusicReverb] =
    useState<MotionMusicReverb>(initialDraft.musicReverb);
  const [musicDelay, setMusicDelay] =
    useState<MotionMusicDelay>(initialDraft.musicDelay);
  const [musicDuckingStrength, setMusicDuckingStrength] =
    useState<MotionMusicDuckingStrength>(initialDraft.musicDuckingStrength);
  const [audioFade, setAudioFade] = useState(initialDraft.audioFade);
  const [motionKind, setMotionKind] = useState<MotionKind>(initialDraft.motion);
  const [motionRatio, setMotionRatio] = useState<MotionRatio>(initialDraft.ratio);
  const [motionQuality, setMotionQuality] =
    useState<MotionQuality>(initialDraft.quality);
  const [motionSeconds, setMotionSeconds] = useState(initialDraft.seconds);
  const [motionScript, setMotionScript] = useState(initialDraft.script);
  const [captionSize, setCaptionSize] = useState<MotionCaptionSize>(initialDraft.captionSize);
  const [captionPosition, setCaptionPosition] =
    useState<MotionCaptionPosition>(initialDraft.captionPosition);
  const [captionBoxed, setCaptionBoxed] = useState(initialDraft.captionBoxed);
  const [captionColor, setCaptionColor] =
    useState<MotionCaptionColor>(initialDraft.captionColor);
  const [captionOutline, setCaptionOutline] =
    useState<MotionCaptionOutline>(initialDraft.captionOutline);
  const [captionShadow, setCaptionShadow] =
    useState<MotionCaptionShadow>(initialDraft.captionShadow);
  const [captionBoxOpacity, setCaptionBoxOpacity] =
    useState<MotionCaptionBoxOpacity>(initialDraft.captionBoxOpacity);
  const [captionLift, setCaptionLift] =
    useState<MotionCaptionLift>(initialDraft.captionLift);
  const [captionWidth, setCaptionWidth] =
    useState<MotionCaptionWidth>(initialDraft.captionWidth);
  const [captionAlign, setCaptionAlign] =
    useState<MotionCaptionAlign>(initialDraft.captionAlign);
  const [motionTransition, setMotionTransition] =
    useState<MotionTransition>(initialDraft.transition);
  const [motionTransitionSpeed, setMotionTransitionSpeed] =
    useState<MotionTransitionSpeed>(initialDraft.transitionSpeed);
  const [motionLogo, setMotionLogo] = useState(initialDraft.logoSrc);
  const [logoPosition, setLogoPosition] =
    useState<MotionLogoPosition>(initialDraft.logoPosition);
  const [logoSize, setLogoSize] = useState<MotionLogoSize>(initialDraft.logoSize);
  const [logoOpacity, setLogoOpacity] = useState(initialDraft.logoOpacity);
  const [clipFade, setClipFade] = useState<MotionClipFade>(initialDraft.clipFade);
  const [imageFit, setImageFit] = useState<MotionImageFit>(initialDraft.imageFit);
  const [cropFocus, setCropFocus] = useState<MotionCropFocus>(initialDraft.cropFocus);
  const [motionIntensity, setMotionIntensity] =
    useState<MotionIntensity>(initialDraft.motionIntensity);
  const [frameRate, setFrameRate] =
    useState<MotionFrameRate>(initialDraft.frameRate);
  const [colorGrade, setColorGrade] =
    useState<MotionColorGrade>(initialDraft.colorGrade);
  const [vignette, setVignette] =
    useState<MotionVignette>(initialDraft.vignette);
  const [grain, setGrain] =
    useState<MotionGrain>(initialDraft.grain);
  const [progressBar, setProgressBar] =
    useState<MotionProgressBar>(initialDraft.progressBar);
  const [progressBarColor, setProgressBarColor] =
    useState<MotionProgressBarColor>(initialDraft.progressBarColor);
  const [frameBorder, setFrameBorder] =
    useState<MotionFrameBorder>(initialDraft.frameBorder);
  const [flipHorizontal, setFlipHorizontal] = useState(initialDraft.flipHorizontal);
  const [imageRotation, setImageRotation] =
    useState<MotionImageRotation>(initialDraft.imageRotation);
  const [imageTone, setImageTone] =
    useState<MotionImageTone>(initialDraft.imageTone);
  const [imageSharpness, setImageSharpness] =
    useState<MotionImageSharpness>(initialDraft.imageSharpness);
  const [imageDenoise, setImageDenoise] =
    useState<MotionImageDenoise>(initialDraft.imageDenoise);
  const [sceneCounter, setSceneCounter] = useState(initialDraft.sceneCounter);
  const [brandText, setBrandText] = useState(initialDraft.brandText);
  const [hookText, setHookText] = useState(initialDraft.hookText);
  const [ctaText, setCtaText] = useState(initialDraft.ctaText);
  const crossfadeSeconds = motionCrossfadeSeconds(motionTransitionSpeed);
  const [previewSceneIndex, setPreviewSceneIndex] = useState(0);
  const [allRatios, setAllRatios] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    saveMotionDraft({
      scenes: motionScenes, audioSrc: motionAudio, musicSrc: motionMusic,
      musicVolume: motionMusicVolume, voiceVolume: motionVoiceVolume, musicDucking,
      voiceNormalize, voiceSpeed, voiceClarity, voiceTrimSilence, voiceCompression, voiceDenoise, voiceDeess, voiceWarmth, voiceBody, voiceBrightness, voiceSoftness, voiceGate, voiceReverb, voicePitch, voiceDelay, musicStart, musicSoftness, musicBass, musicMid, musicBrightness, musicWarmth, musicPresence, musicBody, musicWidth, musicFade, musicNormalize, musicCompression, musicTempo, musicPitch, musicReverb, musicDelay, musicDuckingStrength, audioFade,
      motion: motionKind, ratio: motionRatio,
      quality: motionQuality,
      seconds: motionSeconds, script: motionScript,
      captionSize, captionPosition, captionBoxed, captionColor, captionOutline, captionShadow, captionBoxOpacity, captionLift, captionWidth, captionAlign,
      transition: motionTransition, transitionSpeed: motionTransitionSpeed,
      logoSrc: motionLogo, logoPosition, logoSize, logoOpacity, clipFade,
      imageFit, cropFocus, motionIntensity, frameRate, colorGrade, vignette, grain, progressBar, progressBarColor, frameBorder,
      flipHorizontal, imageRotation, imageTone, imageSharpness, imageDenoise, sceneCounter, brandText, hookText, ctaText,
    });
  }, [motionScenes, motionAudio, motionMusic, motionMusicVolume, motionVoiceVolume,
    musicDucking, voiceNormalize, voiceSpeed, voiceClarity, voiceTrimSilence, voiceCompression, voiceDenoise, voiceDeess, voiceWarmth, voiceBody, voiceBrightness, voiceSoftness, voiceGate, voiceReverb, voicePitch, voiceDelay, musicStart, musicSoftness, musicBass, musicMid, musicBrightness, musicWarmth, musicPresence, musicBody, musicWidth, musicFade, musicNormalize, musicCompression, musicTempo, musicPitch, musicReverb, musicDelay, musicDuckingStrength, audioFade,
    motionKind, motionRatio, motionQuality, motionSeconds, motionScript,
    captionSize, captionPosition, captionBoxed, captionColor, captionOutline, captionShadow, captionBoxOpacity, captionLift, captionWidth, captionAlign,
    motionTransition, motionTransitionSpeed,
    motionLogo, logoPosition, logoSize, logoOpacity, clipFade, imageFit, cropFocus,
    motionIntensity, frameRate, colorGrade, vignette, grain, progressBar, progressBarColor, frameBorder, flipHorizontal, imageRotation, imageTone, imageSharpness, imageDenoise, sceneCounter, brandText, hookText, ctaText]);

  const applyDraft = (draft: MotionDraft) => {
    setMotionScenes(draft.scenes); setMotionAudio(draft.audioSrc);
    setMotionMusic(draft.musicSrc); setMotionMusicVolume(draft.musicVolume);
    setMotionVoiceVolume(draft.voiceVolume); setMusicDucking(draft.musicDucking);
    setVoiceNormalize(draft.voiceNormalize); setVoiceSpeed(draft.voiceSpeed);
    setVoiceClarity(draft.voiceClarity);
    setVoiceTrimSilence(draft.voiceTrimSilence);
    setVoiceCompression(draft.voiceCompression);
    setVoiceDenoise(draft.voiceDenoise);
    setVoiceDeess(draft.voiceDeess);
    setVoiceWarmth(draft.voiceWarmth);
    setVoiceBody(draft.voiceBody);
    setVoiceBrightness(draft.voiceBrightness);
    setVoiceSoftness(draft.voiceSoftness);
    setVoiceGate(draft.voiceGate);
    setVoiceReverb(draft.voiceReverb);
    setVoicePitch(draft.voicePitch);
    setVoiceDelay(draft.voiceDelay); setMusicStart(draft.musicStart);
    setMusicSoftness(draft.musicSoftness);
    setMusicBass(draft.musicBass);
    setMusicMid(draft.musicMid);
    setMusicBrightness(draft.musicBrightness);
    setMusicWarmth(draft.musicWarmth);
    setMusicPresence(draft.musicPresence);
    setMusicBody(draft.musicBody);
    setMusicWidth(draft.musicWidth);
    setMusicFade(draft.musicFade);
    setMusicNormalize(draft.musicNormalize);
    setMusicCompression(draft.musicCompression);
    setMusicTempo(draft.musicTempo);
    setMusicPitch(draft.musicPitch);
    setMusicReverb(draft.musicReverb);
    setMusicDelay(draft.musicDelay);
    setMusicDuckingStrength(draft.musicDuckingStrength);
    setAudioFade(draft.audioFade);
    setMotionKind(draft.motion); setMotionRatio(draft.ratio);
    setMotionQuality(draft.quality);
    setMotionSeconds(draft.seconds); setMotionScript(draft.script);
    setCaptionSize(draft.captionSize); setCaptionPosition(draft.captionPosition);
    setCaptionBoxed(draft.captionBoxed); setCaptionColor(draft.captionColor);
    setCaptionOutline(draft.captionOutline);
    setCaptionShadow(draft.captionShadow);
    setCaptionBoxOpacity(draft.captionBoxOpacity);
    setCaptionLift(draft.captionLift);
    setCaptionWidth(draft.captionWidth);
    setCaptionAlign(draft.captionAlign);
    setMotionTransition(draft.transition);
    setMotionTransitionSpeed(draft.transitionSpeed);
    setMotionLogo(draft.logoSrc); setLogoPosition(draft.logoPosition);
    setLogoSize(draft.logoSize); setLogoOpacity(draft.logoOpacity);
    setClipFade(draft.clipFade); setImageFit(draft.imageFit);
    setCropFocus(draft.cropFocus);
    setMotionIntensity(draft.motionIntensity); setFrameRate(draft.frameRate);
    setColorGrade(draft.colorGrade); setVignette(draft.vignette); setGrain(draft.grain);
    setProgressBar(draft.progressBar); setProgressBarColor(draft.progressBarColor);
    setFrameBorder(draft.frameBorder);
    setFlipHorizontal(draft.flipHorizontal);
    setImageRotation(draft.imageRotation); setImageTone(draft.imageTone);
    setImageSharpness(draft.imageSharpness);
    setImageDenoise(draft.imageDenoise);
    setSceneCounter(draft.sceneCounter);
    setBrandText(draft.brandText); setHookText(draft.hookText); setCtaText(draft.ctaText);
  };
  const currentDraft = (): MotionDraft => ({
    scenes: motionScenes, audioSrc: motionAudio, musicSrc: motionMusic,
    musicVolume: motionMusicVolume, voiceVolume: motionVoiceVolume, musicDucking,
    voiceNormalize, voiceSpeed, voiceClarity, voiceTrimSilence, voiceCompression, voiceDenoise, voiceDeess, voiceWarmth, voiceBody, voiceBrightness, voiceSoftness, voiceGate, voiceReverb, voicePitch, voiceDelay, musicStart, musicSoftness, musicBass, musicMid, musicBrightness, musicWarmth, musicPresence, musicBody, musicWidth, musicFade, musicNormalize, musicCompression, musicTempo, musicPitch, musicReverb, musicDelay, musicDuckingStrength, audioFade,
    motion: motionKind, ratio: motionRatio,
    quality: motionQuality,
    seconds: motionSeconds, script: motionScript,
    captionSize, captionPosition, captionBoxed, captionColor, captionOutline, captionShadow, captionBoxOpacity, captionLift, captionWidth, captionAlign,
    transition: motionTransition, transitionSpeed: motionTransitionSpeed,
    logoSrc: motionLogo, logoPosition, logoSize, logoOpacity, clipFade,
    imageFit, cropFocus, motionIntensity, frameRate, colorGrade, vignette, grain, progressBar, progressBarColor, frameBorder,
    flipHorizontal, imageRotation, imageTone, imageSharpness, imageDenoise, sceneCounter, brandText, hookText, ctaText,
  });

  // Touch order across the three studio histories, so Ctrl+Z inside
  // the panel answers with the most recent operation overall (see
  // studio-history-shortcut). Marked only when a step really lands.
  const [historyOrder, setHistoryOrder] = useState<StudioHistoryId[]>([]);
  const markHistory = (id: StudioHistoryId) =>
    setHistoryOrder((cur) => touchStudioHistoryOrder(cur, id));
  const sectionRef = useRef<HTMLElement>(null);

  // Multi-step undo/redo history for whole-draft replacement (clear,
  // open a named draft, import a draft file): each step is kept until
  // the current draft changes any other way (deep equality check in
  // motion-draft), so undo can never clobber a later manual edit, and
  // consecutive replacements step back one at a time.
  const [draftHistory, setDraftHistory] =
    useState<MotionDraftHistory>(emptyMotionDraftHistory);
  const draftUndoTop = draftHistory.past[draftHistory.past.length - 1];
  const draftRedoTop = draftHistory.future[draftHistory.future.length - 1];
  const DRAFT_UNDO_LABELS: Record<MotionDraftUndoKind, {
    undo: string; redo: string; undone: string; redone: string;
  }> = {
    clear: {
      undo: '撤销清空草稿', redo: '重做清空草稿',
      undone: '已撤销清空，之前的草稿已恢复', redone: '已重做清空草稿',
    },
    open: {
      undo: '撤销打开草稿', redo: '重做打开草稿',
      undone: '已撤销打开草稿，之前的草稿已恢复', redone: '已重做打开草稿',
    },
    import: {
      undo: '撤销导入草稿', redo: '重做导入草稿',
      undone: '已撤销导入草稿，之前的草稿已恢复', redone: '已重做导入草稿',
    },
  };
  const replaceDraft = (kind: MotionDraftUndoKind, draft: MotionDraft) => {
    const next = pushMotionDraftHistory(draftHistory, kind, currentDraft(), draft);
    if (next !== draftHistory) markHistory('draft');
    setDraftHistory(next);
    applyDraft(draft);
  };
  const undoDraftReplace = () => {
    const step = undoMotionDraftHistory(currentDraft(), draftHistory);
    if (!step) return;
    markHistory('draft');
    setDraftHistory(step.history);
    applyDraft(step.draft);
    setMessage(t(DRAFT_UNDO_LABELS[step.kind].undone));
  };
  const redoDraftReplace = () => {
    const step = redoMotionDraftHistory(currentDraft(), draftHistory);
    if (!step) return;
    markHistory('draft');
    setDraftHistory(step.history);
    applyDraft(step.draft);
    setMessage(t(DRAFT_UNDO_LABELS[step.kind].redone));
  };

  const clearDraft = () => {
    const next = nextClearDraftConfirm(confirmClearDraft);
    setConfirmClearDraft(next.armed);
    if (!next.shouldClear) return;
    clearMotionDraft();
    replaceDraft('clear', emptyMotionDraft());
  };

  // Named drafts on this device, so several shorts sequences can coexist
  // instead of the single autosave being overwritten by the next idea.
  const [draftLibrary, setDraftLibrary] = useState<NamedMotionDraft[]>(loadMotionDraftLibrary);
  const [draftName, setDraftName] = useState('');
  // Multi-step undo/redo history for library changes (delete, save
  // over a name, import a library file): each step is kept until the
  // library changes any other way (deep equality check in
  // motion-draft), so undo can never clobber a later save/delete, and
  // consecutive changes step back one at a time. Shown even when the
  // library is empty (deleting the last draft must still be undoable).
  const [libraryHistory, setLibraryHistory] =
    useState<MotionDraftLibraryHistory>(emptyMotionDraftLibraryHistory);
  const libraryUndoTop = libraryHistory.past[libraryHistory.past.length - 1];
  const libraryRedoTop = libraryHistory.future[libraryHistory.future.length - 1];
  const LIBRARY_UNDO_LABELS: Record<MotionDraftLibraryUndoKind, {
    undo: string; redo: string; undone: string; redone: string;
  }> = {
    delete: {
      undo: '撤销删除草稿', redo: '重做删除草稿',
      undone: '已撤销删除，草稿「{name}」已恢复', redone: '已重做删除草稿「{name}」',
    },
    save: {
      undo: '撤销保存草稿', redo: '重做保存草稿',
      undone: '已撤销保存草稿「{name}」，草稿库已恢复', redone: '已重做保存草稿「{name}」',
    },
    'library-import': {
      undo: '撤销导入草稿库', redo: '重做导入草稿库',
      undone: '已撤销导入草稿库，草稿库已恢复', redone: '已重做导入草稿库',
    },
  };
  const applyLibraryChange = (
    kind: MotionDraftLibraryUndoKind, name: string, after: NamedMotionDraft[],
  ) => {
    const next = pushMotionDraftLibraryHistory(
      libraryHistory, kind, name, draftLibrary, after);
    if (next !== libraryHistory) markHistory('library');
    setLibraryHistory(next);
    setDraftLibrary(after);
  };
  const undoLibraryChange = () => {
    const step = undoMotionDraftLibraryHistory(draftLibrary, libraryHistory);
    if (!step) return;
    markHistory('library');
    setLibraryHistory(step.history);
    setDraftLibrary(restoreMotionDraftLibrary(step.library));
    setMessage(t(LIBRARY_UNDO_LABELS[step.kind].undone, { name: step.name }));
  };
  const redoLibraryChange = () => {
    const step = redoMotionDraftLibraryHistory(draftLibrary, libraryHistory);
    if (!step) return;
    markHistory('library');
    setLibraryHistory(step.history);
    setDraftLibrary(restoreMotionDraftLibrary(step.library));
    setMessage(t(LIBRARY_UNDO_LABELS[step.kind].redone, { name: step.name }));
  };
  const importInputRef = useRef<HTMLInputElement>(null);
  const saveNamedDraft = () => {
    const library = saveNamedMotionDraft(draftName, currentDraft());
    if (library) {
      applyLibraryChange('save', library[0].name, library);
      setMessage(t('已保存草稿「{name}」', { name: library[0].name }));
      setDraftName('');
    }
  };

  // Draft file export/import moves a sequence between devices as JSON.
  // The file holds /media/ paths only, not the image/audio bytes.
  const downloadText = (fileName: string, text: string, type: string) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };
  const downloadDraftFile = (name: string, draft: MotionDraft) =>
    downloadText(motionDraftFileName(name), exportMotionDraftFile(name, draft), 'application/json');
  const downloadDraftLibraryFile = () =>
    downloadText('openchatcut-drafts.json', exportMotionDraftLibraryFile(draftLibrary), 'application/json');
  // Sidecar SRT with the exact burned-caption timing, for upload as a
  // real subtitle track. BOM helps Windows players read Arabic UTF-8.
  const downloadSrtFile = () => {
    const srt = buildMotionSrt(motionScenes, motionSeconds, crossfadeSeconds);
    if (!srt) return;
    const base = motionDraftFileName(draftName).replace(/\.json$/, '');
    downloadText(`${base}.srt`, `\uFEFF${srt}`, 'text/plain;charset=utf-8');
  };
  // Same cues/timing as WebVTT for web players/platforms that prefer it.
  const downloadVttFile = () => {
    const vtt = buildMotionVtt(motionScenes, motionSeconds, crossfadeSeconds);
    if (!vtt) return;
    const base = motionDraftFileName(draftName).replace(/\.json$/, '');
    downloadText(`${base}.vtt`, vtt, 'text/vtt;charset=utf-8');
  };
  // SRT import spreads an external subtitle file over the scenes,
  // replacing current captions; durations stay as they are.
  const srtInputRef = useRef<HTMLInputElement>(null);
  const [srtFitDurations, setSrtFitDurations] = useState(false);
  // Import is previewed first: choosing a file only computes the
  // result against the current scenes; nothing changes until the
  // user applies it. Editing scenes meanwhile invalidates the
  // preview (base identity check) instead of clobbering the edit.
  const [srtPreview, setSrtPreview] = useState<{
    base: MotionSceneDraft[]; fileName: string;
    fitDurations: boolean; result: MotionSrtImport;
  } | null>(null);
  const importSrtFile = async (file: File | undefined) => {
    if (!file) return;
    const raw = file.size <= MOTION_SRT_FILE_MAX_BYTES
      ? await file.text().catch(() => null) : null;
    const applied = applyMotionSrt(motionScenes, motionSeconds, raw,
      { fitDurations: srtFitDurations, crossfadeSeconds });
    if (!applied) {
      setSrtPreview(null);
      setMessage(t('SRT 文件无效，未导入任何内容'));
      return;
    }
    setSrtPreview({
      base: motionScenes, fileName: file.name,
      fitDurations: srtFitDurations, result: applied,
    });
  };
  // Multi-step undo/redo history for bulk scene rewrites (SRT import,
  // script spread, audio-duration fit, scene deletion): each step is
  // identity-checked (same as the SRT preview), so undo can never
  // clobber a later manual edit, and consecutive rewrites step back
  // one at a time instead of only the latest being reversible.
  const [bulkHistory, setBulkHistory] =
    useState<MotionBulkHistory>(emptyMotionBulkHistory);
  const bulkUndoTop = bulkHistory.past[bulkHistory.past.length - 1];
  const bulkRedoTop = bulkHistory.future[bulkHistory.future.length - 1];
  const BULK_LABELS: Record<MotionBulkKind, {
    undo: string; redo: string; undone: string; redone: string;
  }> = {
    srt: {
      undo: '撤销 SRT 导入', redo: '重做 SRT 导入',
      undone: '已撤销 SRT 导入，场景字幕与时长已恢复', redone: '已重做 SRT 导入',
    },
    script: {
      undo: '撤销脚本分配', redo: '重做脚本分配',
      undone: '已撤销脚本分配，场景字幕已恢复', redone: '已重做脚本分配',
    },
    'audio-fit': {
      undo: '撤销按音频调整时长', redo: '重做按音频调整时长',
      undone: '已撤销按音频调整时长，场景时长已恢复', redone: '已重做按音频调整时长',
    },
    'scene-delete': {
      undo: '撤销删除场景', redo: '重做删除场景',
      undone: '已撤销删除，场景已恢复', redone: '已重做删除场景',
    },
  };
  const applyBulk = (kind: MotionBulkKind, after: MotionSceneDraft[]) => {
    const next = pushMotionBulkHistory(bulkHistory, kind, motionScenes, after);
    if (next !== bulkHistory) markHistory('bulk');
    setBulkHistory(next);
    setMotionScenes(after);
  };
  const undoBulk = () => {
    const step = undoMotionBulkHistory(motionScenes, bulkHistory);
    if (!step) return;
    markHistory('bulk');
    setBulkHistory(step.history);
    setMotionScenes(step.scenes);
    setMessage(t(BULK_LABELS[step.kind].undone));
  };
  const redoBulk = () => {
    const step = redoMotionBulkHistory(motionScenes, bulkHistory);
    if (!step) return;
    markHistory('bulk');
    setBulkHistory(step.history);
    setMotionScenes(step.scenes);
    setMessage(t(BULK_LABELS[step.kind].redone));
  };
  const applySrtPreview = () => {
    if (!srtPreview || srtPreview.base !== motionScenes) return;
    const applied = srtPreview.result;
    const fitDurations = srtPreview.fitDurations;
    setSrtPreview(null);
    applyBulk('srt', applied.scenes);
    if (fitDurations) {
      setMessage(applied.durationsFitted
        ? tCount('已导入 {n} 条字幕并按其时间调整场景时长', applied.appliedCues)
        : tCount('已导入 {n} 条字幕，但无法按其时间调整时长（字幕少于场景或时长超限），时长未变', applied.appliedCues));
      return;
    }
    setMessage(applied.skippedCues > 0
      ? t('已导入 {n} 条字幕，{m} 条超出视频时长未导入',
        { n: applied.appliedCues, m: applied.skippedCues })
      : tCount('已导入 {n} 条字幕到场景', applied.appliedCues));
  };
  const importDraftFile = async (file: File | undefined) => {
    if (!file) return;
    const raw = file.size <= MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES
      ? await file.text().catch(() => null) : null;
    const libraryFile = parseMotionDraftLibraryFile(raw);
    if (libraryFile) {
      const merged = mergeMotionDraftLibrary(libraryFile);
      applyLibraryChange('library-import', '', merged.library);
      setMessage(tCount('已导入 {n} 个草稿到草稿库', merged.importedCount));
      return;
    }
    const imported = parseMotionDraftFile(raw);
    if (!imported) {
      setMessage(t('草稿文件无效，未导入任何内容'));
      return;
    }
    replaceDraft('import', imported.draft);
    if (imported.name) {
      const library = saveNamedMotionDraft(imported.name, imported.draft);
      if (library) applyLibraryChange('save', imported.name, library);
      setMessage(t('已导入草稿「{name}」', { name: imported.name }));
    } else {
      setMessage(t('已导入草稿'));
    }
  };

  const entries = useMemo(() => studioEntries({ kind, paidEnabled }), [kind, paidEnabled]);
  const selected: StudioEntry | undefined =
    entries.find((e) => e.id === selectedId) ?? defaultStudioEntry(kind, paidEnabled);

  const switchKind = (next: StudioKind) => {
    setKind(next);
    setSelectedId(defaultStudioEntry(next, paidEnabled)?.id);
  };

  const isMotion = selected?.route === 'motion-local';
  const poolImages = (state?.assets ?? []).filter((a) => a.kind === 'image');
  const poolAudio = (state?.assets ?? []).filter((a) => a.kind === 'audio');
  const newSceneId = () => crypto.randomUUID?.()
    ?? `scene_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const motionTotal = motionDraftTotal(motionScenes, motionSeconds, crossfadeSeconds);
  const selectedAudio = poolAudio.find((a) => a.src === motionAudio);
  const audioSeconds = selectedAudio && state?.fps
    ? selectedAudio.durationInFrames / state.fps : 0;
  // Spread the voice track over the scenes (caption-weighted) so the clip
  // ends with the audio instead of trimming or padding it.
  const fitToAudio = () => {
    const fitted = fitScenesToAudio(motionScenes, audioSeconds, crossfadeSeconds);
    if (fitted) { applyBulk('audio-fit', fitted); setMessage(''); }
    else setMessage(t('音频太短或太长，无法分配到这些场景'));
  };

  const generate = async () => {
    if (!selected || busy) return;
    if (isMotion ? motionScenes.length === 0 : !prompt.trim()) return;
    setBusy(true); setMessage('');
    const finalPrompt = applyMarketingPresets(applyCinemaPresets(prompt, presets), presets);
    try {
      if (selected.kind === 'image' && !state && onImportGenerated) {
        const outcome = await postImageGeneration({
          model: selected.route, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        });
        if (outcome.kind === 'paths') {
          for (const path of outcome.paths) {
            await onImportGenerated({ id: path, name: prompt.slice(0, 60), mime: 'image/jpeg', bytes: 0, path, createdAt: Date.now() });
          }
          setMessage(t('已添加到素材池'));
        } else setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (selected.kind === 'image' && state) {
        const outcome = await requestImage({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        if (outcome.kind === 'assets') { onAssets?.(outcome.assets); setMessage(t('已添加到素材池')); }
        else setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (!state) {
        setMessage(t('请在编辑器内打开工作室以生成视频和音频'));
      } else if (isMotion) {
        const motionArgs = {
          scenes: motionScenes.map((scene) => ({
            src: scene.src, caption: scene.caption.trim() || undefined,
            motion: scene.motion || undefined,
            durationSeconds: scene.seconds || undefined,
          })),
          audioSrc: motionAudio || undefined,
          musicSrc: motionMusic || undefined,
          musicVolume: motionMusicVolume / 100,
          voiceVolume: motionVoiceVolume / 100,
          musicDucking, voiceNormalize, voiceSpeed, voiceClarity, voiceTrimSilence, voiceCompression, voiceDenoise, voiceDeess, voiceWarmth, voiceBody, voiceBrightness, voiceSoftness, voiceGate, voiceReverb, voicePitch, voiceDelay, musicStart, musicSoftness, musicBass, musicMid, musicBrightness, musicWarmth, musicPresence, musicBody, musicWidth, musicFade, musicNormalize, musicCompression, musicTempo, musicPitch, musicReverb, musicDelay, musicDuckingStrength, audioFade,
          name: prompt.trim().slice(0, 60) || undefined,
          durationSeconds: motionSeconds, motion: motionKind, ratio: motionRatio,
          quality: motionQuality,
          captionSize, captionPosition, captionBoxed, captionColor, captionOutline, captionShadow, captionBoxOpacity, captionLift, captionWidth, captionAlign,
          transition: motionTransition, transitionSpeed: motionTransitionSpeed,
          logoSrc: motionLogo || undefined, logoPosition, logoSize,
          logoOpacity: logoOpacity / 100, clipFade, imageFit, cropFocus, motionIntensity, frameRate, colorGrade, vignette, grain, progressBar, progressBarColor, frameBorder, flipHorizontal, imageRotation, imageTone, imageSharpness, imageDenoise, sceneCounter, brandText, hookText, ctaText,
        };
        if (allRatios) {
          const { assets, failures } = await submitMotionVideoVariants(
            motionArgs, state,
            (ratio, index, total) => setMessage(
              t('正在渲染 {ratio}（{n}/{total}）', { ratio, n: index + 1, total })));
          if (assets.length) onAssets?.(assets);
          setMessage(failures.length
            ? t('已渲染 {n} 个尺寸，失败：{ratios}', {
              n: assets.length, ratios: failures.map((f) => f.ratio).join('، '),
            })
            : t('已渲染全部 {n} 个尺寸并添加到素材池', { n: assets.length }));
        } else {
          const asset = await submitMotionVideo(motionArgs, state);
          onAssets?.([asset]); setMessage(t('已添加到素材池'));
        }
      } else if (selected.kind === 'video') {
        await submitVideo({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (selected.kind === 'music') {
        await submitMusic({
          provider: selected.route as never, prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('已开始生成，结果将出现在素材池中'));
      } else {
        const asset = await submitVoice({
          provider: selected.route as never, voiceId: '', text: prompt,
        } as never, state);
        onAssets?.([asset]); setMessage(t('已添加到素材池'));
      }
    } catch (error) {
      setMessage(displayGenerationError(error instanceof Error ? error.message : String(error), t));
    } finally { setBusy(false); }
  };

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y inside the motion studio undo and
  // redo studio operations (most recent first across scenes, draft
  // and library) instead of the timeline. Text fields keep native
  // text undo; outside the motion entry the chord is untouched, so
  // the global timeline shortcut still works everywhere else. When
  // nothing studio-side can apply the chord is still swallowed here
  // rather than silently undoing the timeline behind the popover.
  const onStudioKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!isMotion) return;
    const target = event.target as HTMLElement;
    const input = target.closest('input');
    const typing = !!target.closest('textarea, [contenteditable="true"]')
      || (!!input && !['checkbox', 'radio', 'range', 'file', 'button']
        .includes(input.type));
    const action = resolveStudioHistoryShortcut({
      key: event.key, code: event.code, ctrlKey: event.ctrlKey,
      metaKey: event.metaKey, altKey: event.altKey,
      shiftKey: event.shiftKey, typing,
    });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    const available = action === 'undo' ? {
      bulk: !!undoMotionBulkHistory(motionScenes, bulkHistory),
      draft: !!undoMotionDraftHistory(currentDraft(), draftHistory),
      library: !!undoMotionDraftLibraryHistory(draftLibrary, libraryHistory),
    } : {
      bulk: !!redoMotionBulkHistory(motionScenes, bulkHistory),
      draft: !!redoMotionDraftHistory(currentDraft(), draftHistory),
      library: !!redoMotionDraftLibraryHistory(draftLibrary, libraryHistory),
    };
    const picked = pickStudioHistory(historyOrder, available);
    if (!picked) return;
    if (action === 'undo') {
      if (picked === 'bulk') undoBulk();
      else if (picked === 'draft') undoDraftReplace();
      else undoLibraryChange();
    } else if (picked === 'bulk') redoBulk();
    else if (picked === 'draft') redoDraftReplace();
    else redoLibraryChange();
    // The clicked/focused undo button may unmount after the step;
    // keep focus in the panel so the next chord stays studio-scoped.
    sectionRef.current?.focus({ preventScroll: true });
  };

  return (
    <section ref={sectionRef} tabIndex={-1} onKeyDown={onStudioKeyDown}
      aria-label={t('工作室')}
      style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, outline: 'none' }}>
      <header style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{t('工作室')}</b>
        {KINDS.map(({ kind: k, labelKey }) => (
          <button key={k} type="button" onClick={() => switchKind(k)}
            aria-pressed={kind === k} style={{ fontWeight: kind === k ? 700 : 400 }}>
            {t(labelKey)}
          </button>
        ))}
        <label style={{ marginInlineStart: 'auto', fontSize: 12 }}>
          <input type="checkbox" checked={paidEnabled}
            onChange={(e) => setPaidEnabled(e.target.checked)} /> {t('显示付费项')}
        </label>
      </header>

      <div role="listbox" aria-label={t('模型列表')} style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
        {entries.map((e) => (
          <button key={e.id} type="button" role="option" aria-selected={selected?.id === e.id}
            onClick={() => setSelectedId(e.id)}
            style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'start', fontWeight: selected?.id === e.id ? 700 : 400 }}>
            <span><bdi>{t(e.label)}</bdi></span>
            <small>{e.provider}</small>
            <small data-source={e.source} style={{ marginInlineStart: 'auto' }}>{t(badgeFor(e).labelKey)}</small>
          </button>
        ))}
        {entries.length === 0 && <small>{t('此类型暂无免费或订阅路径')}</small>}
      </div>

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('电影预设')}>
          {CINEMA_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {getLocale() === 'ar' ? p.labelAr : p.labelEn}
            </button>
          ))}
        </div>
      )}

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('营销预设')}>
          {MARKETING_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {getLocale() === 'ar' ? p.labelAr : p.labelEn}
            </button>
          ))}
        </div>
      )}

      {isMotion && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <small>{t('选择一张或多张图片（按顺序），将在本地用相机运动和柔和转场制成视频，完全免费')}</small>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <small>{t('草稿会自动保存在本机')}</small>
            {draftUndoTop && undoMotionDraftHistory(currentDraft(), draftHistory) && (
              <button type="button" onClick={undoDraftReplace} style={{ fontSize: 12 }}>
                {t(DRAFT_UNDO_LABELS[draftUndoTop.kind].undo)}
                {draftHistory.past.length > 1 ? ` (${draftHistory.past.length})` : ''}
              </button>
            )}
            {draftRedoTop && redoMotionDraftHistory(currentDraft(), draftHistory) && (
              <button type="button" onClick={redoDraftReplace} style={{ fontSize: 12 }}>
                {t(DRAFT_UNDO_LABELS[draftRedoTop.kind].redo)}
                {draftHistory.future.length > 1 ? ` (${draftHistory.future.length})` : ''}
              </button>
            )}
            {(motionScenes.length > 0 || motionScript) && (
              <button type="button" onClick={clearDraft}
                aria-label={confirmClearDraft ? t('确认清空草稿') : t('清空草稿')}
                style={{ fontSize: 12, marginInlineStart: 'auto' }}>
                {confirmClearDraft ? t('确认清空草稿') : t('清空草稿')}
              </button>
            )}
          </div>
          <small>{t('在工作室内按 Ctrl+Z 撤销、Ctrl+Shift+Z 重做（文本框内为文本撤销）')}</small>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <input type="text" maxLength={60} value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={t('草稿名称（例如：产品短片）')}
              aria-label={t('草稿名称（例如：产品短片）')} style={{ fontSize: 12, flex: 1 }} />
            <button type="button" disabled={!draftName.trim() || motionScenes.length === 0}
              onClick={saveNamedDraft} style={{ fontSize: 12 }}>
              {t('保存命名草稿')}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" disabled={motionScenes.length === 0 && !motionScript}
              onClick={() => downloadDraftFile(draftName, currentDraft())} style={{ fontSize: 12 }}>
              {t('导出草稿文件')}
            </button>
            <button type="button" onClick={() => importInputRef.current?.click()} style={{ fontSize: 12 }}>
              {t('导入草稿文件')}
            </button>
            <button type="button" disabled={draftLibrary.length === 0}
              onClick={downloadDraftLibraryFile} style={{ fontSize: 12 }}>
              {t('导出全部草稿')}
            </button>
            <input ref={importInputRef} type="file" accept=".json,application/json" hidden
              aria-label={t('导入草稿文件')}
              onChange={(e) => { void importDraftFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <small>{t('草稿文件不包含图片和音频本身，只包含其路径——另一台设备上需要有相同文件')}</small>
          {(draftLibrary.length > 0
            || undoMotionDraftLibraryHistory(draftLibrary, libraryHistory)
            || redoMotionDraftLibraryHistory(draftLibrary, libraryHistory)) && (
            <div role="group" aria-label={t('已保存的草稿')}
              style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 110, overflowY: 'auto' }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <small>{t('已保存的草稿')}</small>
                {libraryUndoTop
                  && undoMotionDraftLibraryHistory(draftLibrary, libraryHistory) && (
                  <button type="button" onClick={undoLibraryChange} style={{ fontSize: 12 }}>
                    {t(LIBRARY_UNDO_LABELS[libraryUndoTop.kind].undo)}
                    {libraryHistory.past.length > 1 ? ` (${libraryHistory.past.length})` : ''}
                  </button>
                )}
                {libraryRedoTop
                  && redoMotionDraftLibraryHistory(draftLibrary, libraryHistory) && (
                  <button type="button" onClick={redoLibraryChange} style={{ fontSize: 12 }}>
                    {t(LIBRARY_UNDO_LABELS[libraryRedoTop.kind].redo)}
                    {libraryHistory.future.length > 1 ? ` (${libraryHistory.future.length})` : ''}
                  </button>
                )}
              </div>
              {draftLibrary.map((entry) => (
                <div key={entry.name} style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span dir="auto" style={{ unicodeBidi: 'plaintext' }}><bdi>{entry.name}</bdi></span>
                  <small>{tCount('已选 {n} 个场景', entry.draft.scenes.length)}</small>
                  <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 2 }}>
                    <button type="button" style={{ fontSize: 12 }}
                      onClick={() => { replaceDraft('open', entry.draft); setMessage(t('已打开草稿「{name}」', { name: entry.name })); }}>
                      {t('打开')}
                    </button>
                    <button type="button" style={{ fontSize: 12 }}
                      aria-label={t('导出草稿「{name}」', { name: entry.name })}
                      onClick={() => downloadDraftFile(entry.name, entry.draft)}>
                      {t('导出草稿文件')}
                    </button>
                    <button type="button" style={{ fontSize: 12 }}
                      aria-label={confirmDeleteDraftName === entry.name
                        ? t('确认删除草稿「{name}」', { name: entry.name })
                        : t('删除草稿「{name}」', { name: entry.name })}
                      onClick={() => {
                        const next = nextDraftDeleteConfirm(confirmDeleteDraftName, entry.name);
                        setConfirmDeleteDraftName(next.armedName);
                        if (next.shouldDelete) {
                          applyLibraryChange('delete', entry.name, deleteNamedMotionDraft(entry.name));
                        }
                      }}>
                      {confirmDeleteDraftName === entry.name ? t('确认删除') : t('删除')}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
          <div role="group" aria-label={t('场景图片（按顺序）')}
            style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 110, overflowY: 'auto' }}>
            {poolImages.map((a) => {
              const used = motionScenes.filter((scene) => scene.src === a.src).length;
              return (
                <div key={a.id} style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span dir="auto" style={{ unicodeBidi: 'plaintext' }}><bdi>{a.name}</bdi></span>
                  {used > 0 && <small>{tCount('已用 {n} 次', used)}</small>}
                  <button type="button" disabled={motionScenes.length >= MOTION_SCENE_LIMIT}
                    onClick={() => setMotionScenes((cur) => addScene(cur, a.src, a.name, newSceneId))}
                    style={{ fontSize: 12, marginInlineStart: 'auto' }}>
                    {t('添加场景')}
                  </button>
                </div>
              );
            })}
          </div>
          {motionScenes.length > 0 && (
            <ol aria-label={t('场景图片（按顺序）')}
              style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: 0, padding: 0, listStyle: 'none', maxHeight: 260, overflowY: 'auto' }}>
              {motionScenes.map((scene, order) => (
                <li key={scene.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                    <b>{order + 1}</b>
                    <span dir="auto" style={{ unicodeBidi: 'plaintext' }}><bdi>{scene.name}</bdi></span>
                    <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 2 }}>
                      <button type="button" disabled={order === 0} aria-label={t('上移场景 {n}', { n: order + 1 })}
                        onClick={() => setMotionScenes((cur) => moveScene(cur, scene.id, -1))}>↑</button>
                      <button type="button" disabled={order === motionScenes.length - 1}
                        aria-label={t('下移场景 {n}', { n: order + 1 })}
                        onClick={() => setMotionScenes((cur) => moveScene(cur, scene.id, 1))}>↓</button>
                      <button type="button" disabled={motionScenes.length >= MOTION_SCENE_LIMIT}
                        aria-label={t('复制场景 {n}', { n: order + 1 })}
                        onClick={() => setMotionScenes((cur) => duplicateScene(cur, scene.id, newSceneId))}>
                        {t('复制')}
                      </button>
                      <button type="button"
                        aria-label={confirmDeleteSceneId === scene.id
                          ? t('确认删除场景 {n}', { n: order + 1 })
                          : t('删除场景 {n}', { n: order + 1 })}
                        onClick={() => {
                          const next = nextSceneDeleteConfirm(confirmDeleteSceneId, scene.id);
                          setConfirmDeleteSceneId(next.armedId);
                          if (next.shouldDelete) {
                            applyBulk('scene-delete', removeScene(motionScenes, scene.id));
                          }
                        }}>
                        {confirmDeleteSceneId === scene.id ? t('确认删除') : t('删除')}
                      </button>
                    </span>
                  </div>
                  <input type="text" maxLength={280} value={scene.caption}
                    onChange={(e) => setMotionScenes((cur) => updateScene(cur, scene.id, { caption: e.target.value }))}
                    placeholder={t('场景 {n} 字幕（可选）', { n: order + 1 })}
                    aria-label={t('场景 {n} 字幕（可选）', { n: order + 1 })}
                    style={{ fontSize: 12, marginInlineStart: 22 }} />
                  <div style={{ display: 'flex', gap: 4, marginInlineStart: 22 }}>
                    <select value={scene.motion}
                      onChange={(e) => setMotionScenes((cur) => updateScene(cur, scene.id, { motion: e.target.value as MotionKind | '' }))}
                      aria-label={t('场景 {n} 运动', { n: order + 1 })} style={{ fontSize: 12 }}>
                      <option value="">{t('通用运动')}</option>
                      <option value="zoom-in">{t('推近')}</option>
                      <option value="zoom-out">{t('拉远')}</option>
                      <option value="pan-left">{t('向左平移')}</option>
                      <option value="pan-right">{t('向右平移')}</option>
                      <option value="pan-up">{t('向上平移')}</option>
                      <option value="pan-down">{t('向下平移')}</option>
                      <option value="static">{t('静止')}</option>
                    </select>
                    <label style={{ fontSize: 12 }}>
                      {t('场景 {n} 时长（秒）', { n: order + 1 })}
                      <input type="number" min={1} max={30} step={0.1} placeholder={String(motionSeconds)}
                        value={scene.seconds}
                        onChange={(e) => setMotionScenes((cur) => updateScene(cur, scene.id, {
                          seconds: e.target.value === '' ? ''
                            : Math.min(30, Math.max(1, Number(e.target.value) || motionSeconds)),
                        }))}
                        style={{ width: 60, marginInlineStart: 4, fontSize: 12 }} />
                    </label>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {((bulkUndoTop && motionScenes === bulkUndoTop.after)
            || (bulkRedoTop && motionScenes === bulkRedoTop.before)) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {bulkUndoTop && motionScenes === bulkUndoTop.after && (
                <button type="button" onClick={undoBulk} style={{ fontSize: 12 }}>
                  {t(BULK_LABELS[bulkUndoTop.kind].undo)}
                  {bulkHistory.past.length > 1 ? ` (${bulkHistory.past.length})` : ''}
                </button>
              )}
              {bulkRedoTop && motionScenes === bulkRedoTop.before && (
                <button type="button" onClick={redoBulk} style={{ fontSize: 12 }}>
                  {t(BULK_LABELS[bulkRedoTop.kind].redo)}
                  {bulkHistory.future.length > 1 ? ` (${bulkHistory.future.length})` : ''}
                </button>
              )}
            </div>
          )}
          {poolImages.length === 0 && <small>{t('素材池中还没有图片——先生成或导入一张')}</small>}
          {motionScenes.length > 0 && <small>{tCount('已选 {n} 个场景', motionScenes.length)} — {t('字幕将烧录到视频本身')} — {tCount('总时长约 {n} 秒', motionTotal)}</small>}
          {motionScenes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <textarea value={motionScript} onChange={(e) => setMotionScript(e.target.value)} rows={3}
                placeholder={t('在此粘贴脚本，每行一个场景')}
                aria-label={t('在此粘贴脚本，每行一个场景')} style={{ fontSize: 12 }} />
              <button type="button" disabled={!motionScript.trim()}
                onClick={() => applyBulk('script', spreadScript(motionScenes, motionScript))}
                style={{ fontSize: 12, alignSelf: 'flex-start' }}>
                {t('将脚本分配到场景')}
              </button>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" disabled={!hasMotionCaptions(motionScenes)} onClick={downloadSrtFile}
                  style={{ fontSize: 12 }}>
                  {t('导出字幕 SRT')}
                </button>
                <button type="button" disabled={!hasMotionCaptions(motionScenes)} onClick={downloadVttFile}
                  style={{ fontSize: 12 }}>
                  {t('导出字幕 WebVTT')}
                </button>
                <button type="button" onClick={() => srtInputRef.current?.click()}
                  style={{ fontSize: 12 }}>
                  {t('导入字幕 SRT/WebVTT')}
                </button>
                <input ref={srtInputRef} type="file" accept=".srt,.vtt,text/plain,text/vtt" hidden
                  aria-label={t('导入字幕 SRT/WebVTT')}
                  onChange={(e) => { void importSrtFile(e.target.files?.[0]); e.target.value = ''; }} />
                <small>{t('字幕文件与烧录字幕使用相同的时间轴，可上传到 YouTube 等平台')}</small>
                <small>{t('导入的 SRT 将替换当前场景字幕（时长不变）')}</small>
                <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input type="checkbox" checked={srtFitDurations}
                    onChange={(e) => setSrtFitDurations(e.target.checked)} />
                  {t('按 SRT 时间调整场景时长')}
                </label>
              </div>
              {srtPreview && srtPreview.base === motionScenes && (
                <div style={{
                  display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12,
                  border: '1px solid currentColor', borderRadius: 6, padding: 8,
                }}>
                  <strong>{t('SRT 导入预览：{name}', { name: srtPreview.fileName })}</strong>
                  <small>
                    {tCount('将导入 {n} 条字幕', srtPreview.result.appliedCues)}
                    {srtPreview.result.skippedCues > 0
                      && ` — ${t('{m} 条超出视频时长将被跳过', { m: srtPreview.result.skippedCues })}`}
                    {srtPreview.fitDurations && !srtPreview.result.durationsFitted
                      && ` — ${t('无法按其时间调整时长，时长将保持不变')}`}
                  </small>
                  {srtPreview.result.scenes.map((scene, i) => (
                    <small key={scene.id} style={{ whiteSpace: 'pre-line' }}>
                      {i + 1}. {scene.caption || t('（无字幕）')}
                      {srtPreview.result.durationsFitted
                        && ` — ${t('{a} 秒 → {b} 秒', {
                          a: motionScenes[i].seconds || motionSeconds,
                          b: scene.seconds,
                        })}`}
                    </small>
                  ))}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" onClick={applySrtPreview} style={{ fontSize: 12 }}>
                      {t('应用导入')}
                    </button>
                    <button type="button" onClick={() => setSrtPreview(null)} style={{ fontSize: 12 }}>
                      {t('取消')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <select value={motionAudio} onChange={(e) => setMotionAudio(e.target.value)}
            aria-label={t('伴随音频（可选）')}>
            <option value="">{t('无音频')}</option>
            {poolAudio.map((a) => <option key={a.id} value={a.src}>{a.name}</option>)}
          </select>
          {motionAudio && <small>{t('音频将适配视频长度（裁剪或静音补齐）')}</small>}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={voiceNormalize}
                onChange={(e) => setVoiceNormalize(e.target.checked)} />
              {t('自动统一人声响度')}
              <small>{t('忽轻忽重的人声会拉到同一水平')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声速度')}
              <select value={voiceSpeed}
                onChange={(e) => setVoiceSpeed(e.target.value as MotionVoiceSpeed)}
                aria-label={t('人声速度')} style={{ fontSize: 12 }}>
                <option value="slow">{t('慢速 0.9x')}</option>
                <option value="normal">{t('正常速度')}</option>
                <option value="fast">{t('快速 1.15x')}</option>
                <option value="faster">{t('更快 1.3x')}</option>
              </select>
              <small>{t('加快或放慢人声，音调不变')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声清晰度')}
              <select value={voiceClarity}
                onChange={(e) => setVoiceClarity(e.target.value as MotionVoiceClarity)}
                aria-label={t('人声清晰度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度清晰')}</option>
                <option value="strong">{t('强力清晰降噪')}</option>
              </select>
              <small>{t('去掉低频噪音，让人声更清楚')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={voiceTrimSilence}
                onChange={(e) => setVoiceTrimSilence(e.target.checked)} />
              {t('自动剪掉人声首尾静音')}
              <small>{t('录音开头和结尾的安静部分会被剪掉，声音马上开始')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声压缩')}
              <select value={voiceCompression}
                onChange={(e) => setVoiceCompression(e.target.value as MotionVoiceCompression)}
                aria-label={t('人声压缩')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度压缩')}</option>
                <option value="strong">{t('强力压缩')}</option>
              </select>
              <small>{t('忽大忽小的人声会拉近，轻声也听得清')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声降噪')}
              <select value={voiceDenoise}
                onChange={(e) => setVoiceDenoise(e.target.value as MotionVoiceDenoise)}
                aria-label={t('人声降噪')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度降噪')}</option>
                <option value="strong">{t('强力降噪')}</option>
              </select>
              <small>{t('去掉风扇和房间的背景噪音，保留人声')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声去齿音')}
              <select value={voiceDeess}
                onChange={(e) => setVoiceDeess(e.target.value as MotionVoiceDeess)}
                aria-label={t('人声去齿音')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度去齿音')}</option>
                <option value="strong">{t('强力去齿音')}</option>
              </select>
              <small>{t('柔和刺耳的 s 和 sh 音，不影响说话声')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声温暖度')}
              <select value={voiceWarmth}
                onChange={(e) => setVoiceWarmth(e.target.value as MotionVoiceWarmth)}
                aria-label={t('人声温暖度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度温暖')}</option>
                <option value="strong">{t('强力温暖')}</option>
              </select>
              <small>{t('给单薄的人声加低频厚度，更接近录音棚')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声饱满度')}
              <select value={voiceBody}
                onChange={(e) => setVoiceBody(e.target.value as MotionVoiceBody)}
                aria-label={t('人声饱满度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻微饱满')}</option>
                <option value="strong">{t('明显饱满')}</option>
              </select>
              <small>{t('给空洞的人声加上中低频厚度，更有胸腔感')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声亮度')}
              <select value={voiceBrightness}
                onChange={(e) => setVoiceBrightness(e.target.value as MotionVoiceBrightness)}
                aria-label={t('人声亮度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻微提亮')}</option>
                <option value="strong">{t('明显提亮')}</option>
              </select>
              <small>{t('给发闷的人声加上高频空气感，更透亮')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声柔和度')}
              <select value={voiceSoftness}
                onChange={(e) => setVoiceSoftness(e.target.value as MotionVoiceSoftness)}
                aria-label={t('人声柔和度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻微柔和')}</option>
                <option value="strong">{t('明显柔和')}</option>
              </select>
              <small>{t('去掉人声刺耳的高频，听起来更顺耳不刮耳朵')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声噪声门')}
              <select value={voiceGate}
                onChange={(e) => setVoiceGate(e.target.value as MotionVoiceGate)}
                aria-label={t('人声噪声门')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度噪声门')}</option>
                <option value="strong">{t('强力噪声门')}</option>
              </select>
              <small>{t('压低句间停顿里的房间噪声，说话声不变')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声混响')}
              <select value={voiceReverb}
                onChange={(e) => setVoiceReverb(e.target.value as MotionVoiceReverb)}
                aria-label={t('人声混响')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="light">{t('轻度混响')}</option>
                <option value="strong">{t('强力混响')}</option>
              </select>
              <small>{t('给干巴巴的人声加一点空间感，像在房间里说话')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声音调')}
              <select value={voicePitch}
                onChange={(e) => setVoicePitch(e.target.value as MotionVoicePitch)}
                aria-label={t('人声音调')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始人声')}</option>
                <option value="lower">{t('低沉一点')}</option>
                <option value="deep">{t('低沉很多')}</option>
                <option value="higher">{t('高一点')}</option>
              </select>
              <small>{t('改变人声音调但不改变时长，做角色声或隐藏原声')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('人声延迟')}
              <select value={voiceDelay}
                onChange={(e) => setVoiceDelay(e.target.value as MotionVoiceDelay)}
                aria-label={t('人声延迟')} style={{ fontSize: 12 }}>
                <option value="none">{t('立即开始')}</option>
                <option value="half">{t('延迟 0.5 秒')}</option>
                <option value="one">{t('延迟 1 秒')}</option>
                <option value="two">{t('延迟 2 秒')}</option>
              </select>
              <small>{t('让开头画面先出现，再开始人声')}</small>
            </label>
          )}
          {motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              {t('人声音量 {n}%', { n: motionVoiceVolume })}
              <input type="range" min={0} max={150} value={motionVoiceVolume}
                onChange={(e) => setMotionVoiceVolume(Number(e.target.value))} />
              <small>{t('超过100%可放大较轻的人声')}</small>
            </label>
          )}
          {motionAudio && audioSeconds > 0 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <small>{tCount('音频时长约 {n} 秒', Math.round(audioSeconds * 10) / 10)}</small>
              <button type="button" disabled={motionScenes.length === 0} onClick={fitToAudio}
                style={{ fontSize: 12 }}>
                {t('按音频时长分配场景')}
              </button>
            </div>
          )}
          <select value={motionMusic} onChange={(e) => setMotionMusic(e.target.value)}
            aria-label={t('背景音乐（可选）')}>
            <option value="">{t('无背景音乐')}</option>
            {poolAudio.map((a) => <option key={a.id} value={a.src}>{a.name}</option>)}
          </select>
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              {t('音乐音量 {n}%', { n: isolateLtr(String(motionMusicVolume)) })}
              <input type="range" min={0} max={100} value={motionMusicVolume}
                onChange={(e) => setMotionMusicVolume(Number(e.target.value))} />
              <small>{t('音乐将循环并淡入淡出，位于人声之下')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐开始位置')}
              <select value={musicStart}
                onChange={(e) => setMusicStart(e.target.value as MotionMusicStart)}
                aria-label={t('音乐开始位置')} style={{ fontSize: 12 }}>
                <option value="start">{t('从头开始')}</option>
                <option value="skip5">{t('跳过5秒')}</option>
                <option value="skip15">{t('跳过15秒')}</option>
                <option value="skip30">{t('跳过30秒')}</option>
              </select>
              <small>{t('跳过音乐前奏，直接进入精彩部分；跳过超过音乐长度则无音乐')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐柔和度')}
              <select value={musicSoftness}
                onChange={(e) => setMusicSoftness(e.target.value as MotionMusicSoftness)}
                aria-label={t('音乐柔和度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微柔和')}</option>
                <option value="strong">{t('明显柔和')}</option>
              </select>
              <small>{t('去掉音乐刺耳的高频，让它不和人声抢戏')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐低频')}
              <select value={musicBass}
                onChange={(e) => setMusicBass(e.target.value as MotionMusicBass)}
                aria-label={t('音乐低频')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微减低频')}</option>
                <option value="strong">{t('明显减低频')}</option>
              </select>
              <small>{t('减轻音乐沉重的低频，让人声更清楚')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐人声空间')}
              <select value={musicMid}
                onChange={(e) => setMusicMid(e.target.value as MotionMusicMid)}
                aria-label={t('音乐人声空间')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微让人声')}</option>
                <option value="strong">{t('明显让人声')}</option>
              </select>
              <small>{t('在音乐里给人声留出位置，解说更清楚')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐亮度')}
              <select value={musicBrightness}
                onChange={(e) => setMusicBrightness(e.target.value as MotionMusicBrightness)}
                aria-label={t('音乐亮度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微提亮')}</option>
                <option value="strong">{t('明显提亮')}</option>
              </select>
              <small>{t('提亮发闷的音乐，让它重新有光泽')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐温暖度')}
              <select value={musicWarmth}
                onChange={(e) => setMusicWarmth(e.target.value as MotionMusicWarmth)}
                aria-label={t('音乐温暖度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微增暖')}</option>
                <option value="strong">{t('明显增暖')}</option>
              </select>
              <small>{t('给单薄的音乐加上低频厚度，让它更饱满')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐存在感')}
              <select value={musicPresence}
                onChange={(e) => setMusicPresence(e.target.value as MotionMusicPresence)}
                aria-label={t('音乐存在感')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微突出')}</option>
                <option value="strong">{t('明显突出')}</option>
              </select>
              <small>{t('把沉闷的音乐推到前面，更有存在感')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐饱满度')}
              <select value={musicBody}
                onChange={(e) => setMusicBody(e.target.value as MotionMusicBody)}
                aria-label={t('音乐饱满度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微饱满')}</option>
                <option value="strong">{t('明显饱满')}</option>
              </select>
              <small>{t('给空洞的音乐加上中低频厚度')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐立体声宽度')}
              <select value={musicWidth}
                onChange={(e) => setMusicWidth(e.target.value as MotionMusicWidth)}
                aria-label={t('音乐立体声宽度')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微收窄')}</option>
                <option value="strong">{t('明显收窄')}</option>
              </select>
              <small>{t('收窄音乐的立体声，让它不包围人声')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐淡入淡出时长')}
              <select value={musicFade}
                onChange={(e) => setMusicFade(e.target.value as MotionMusicFade)}
                aria-label={t('音乐淡入淡出时长')} style={{ fontSize: 12 }}>
                <option value="none">{t('不淡入淡出')}</option>
                <option value="short">{t('短淡入淡出')}</option>
                <option value="normal">{t('普通淡入淡出')}</option>
                <option value="long">{t('长淡入淡出')}</option>
              </select>
              <small>{t('控制音乐在开头和结尾淡入淡出的时长')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={musicNormalize}
                onChange={(e) => setMusicNormalize(e.target.checked)} />
              {t('自动统一音乐响度')}
              <small>{t('忽轻忽重的音乐会拉到同一水平')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐压缩')}
              <select value={musicCompression}
                onChange={(e) => setMusicCompression(e.target.value as MotionMusicCompression)}
                aria-label={t('音乐压缩')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻微压缩')}</option>
                <option value="strong">{t('明显压缩')}</option>
              </select>
              <small>{t('拉近音乐轻重之间的差距，轻的不消失、重的不盖人声')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐速度')}
              <select value={musicTempo}
                onChange={(e) => setMusicTempo(e.target.value as MotionMusicTempo)}
                aria-label={t('音乐速度')} style={{ fontSize: 12 }}>
                <option value="slower">{t('稍慢的音乐')}</option>
                <option value="normal">{t('音乐原速')}</option>
                <option value="faster">{t('稍快的音乐')}</option>
                <option value="fastest">{t('明显更快的音乐')}</option>
              </select>
              <small>{t('加快或放慢音乐节奏，音调不变')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐音调')}
              <select value={musicPitch}
                onChange={(e) => setMusicPitch(e.target.value as MotionMusicPitch)}
                aria-label={t('音乐音调')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="lower">{t('稍低的音乐')}</option>
                <option value="deep">{t('明显更低的音乐')}</option>
                <option value="higher">{t('稍高的音乐')}</option>
              </select>
              <small>{t('升高或降低音乐音调，速度不变')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐混响')}
              <select value={musicReverb}
                onChange={(e) => setMusicReverb(e.target.value as MotionMusicReverb)}
                aria-label={t('音乐混响')} style={{ fontSize: 12 }}>
                <option value="off">{t('原始音乐')}</option>
                <option value="light">{t('轻度混响')}</option>
                <option value="strong">{t('强力混响')}</option>
              </select>
              <small>{t('给干巴巴的音乐加一点空间感，像在房间里播放')}</small>
            </label>
          )}
          {motionMusic && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐延迟')}
              <select value={musicDelay}
                onChange={(e) => setMusicDelay(e.target.value as MotionMusicDelay)}
                aria-label={t('音乐延迟')} style={{ fontSize: 12 }}>
                <option value="none">{t('立即开始')}</option>
                <option value="half">{t('延迟 0.5 秒')}</option>
                <option value="one">{t('延迟 1 秒')}</option>
                <option value="two">{t('延迟 2 秒')}</option>
              </select>
              <small>{t('让开头先安静一下，再让音乐进来')}</small>
            </label>
          )}
          {motionMusic && motionAudio && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={musicDucking}
                onChange={(e) => setMusicDucking(e.target.checked)} />
              {t('人声时自动降低音乐')}
              <small>{t('音乐会在你说话时自动变轻，停下后恢复')}</small>
            </label>
          )}
          {motionMusic && motionAudio && musicDucking && (
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('音乐避让强度')}
              <select value={musicDuckingStrength}
                onChange={(e) => setMusicDuckingStrength(e.target.value as MotionMusicDuckingStrength)}
                aria-label={t('音乐避让强度')} style={{ fontSize: 12 }}>
                <option value="light">{t('轻度避让')}</option>
                <option value="normal">{t('普通避让')}</option>
                <option value="strong">{t('强力避让')}</option>
              </select>
              <small>{t('说话时音乐降多少，强力让讲解更清楚')}</small>
            </label>
          )}
          {(motionAudio || motionMusic) && (
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={audioFade}
                onChange={(e) => setAudioFade(e.target.checked)} />
              {t('整段音频淡入淡出')}
              <small>{t('声音会在开头和结尾平滑淡入淡出，不会突然开始或切断')}</small>
            </label>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select value={motionKind} onChange={(e) => setMotionKind(e.target.value as MotionKind)}
              aria-label={t('相机运动')}>
              <option value="zoom-in">{t('推近')}</option>
              <option value="zoom-out">{t('拉远')}</option>
              <option value="pan-left">{t('向左平移')}</option>
              <option value="pan-right">{t('向右平移')}</option>
              <option value="pan-up">{t('向上平移')}</option>
              <option value="pan-down">{t('向下平移')}</option>
              <option value="static">{t('静止')}</option>
            </select>
            <select value={motionRatio} onChange={(e) => setMotionRatio(e.target.value as MotionRatio)}
              aria-label={t('视频尺寸')}>
              <option value="9:16">9:16</option>
              <option value="4:5">4:5</option>
              <option value="16:9">16:9</option>
              <option value="1:1">1:1</option>
            </select>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('视频画质')}
              <select value={motionQuality}
                onChange={(e) => setMotionQuality(e.target.value as MotionQuality)}
                aria-label={t('视频画质')} style={{ fontSize: 12 }}>
                <option value="standard">{t('标准画质')}</option>
                <option value="high">{t('高清画质')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('场景转场')}
              <select value={motionTransition}
                onChange={(e) => setMotionTransition(e.target.value as MotionTransition)}
                aria-label={t('场景转场')} style={{ fontSize: 12 }}>
                <option value="fade">{t('淡入淡出')}</option>
                <option value="fadeblack">{t('淡入黑场')}</option>
                <option value="fadewhite">{t('淡入白场')}</option>
                <option value="slideleft">{t('滑动转场')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('转场速度')}
              <select value={motionTransitionSpeed}
                onChange={(e) => setMotionTransitionSpeed(e.target.value as MotionTransitionSpeed)}
                aria-label={t('转场速度')} style={{ fontSize: 12 }}>
                <option value="fast">{t('快速转场')}</option>
                <option value="normal">{t('正常转场')}</option>
                <option value="slow">{t('缓慢转场')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('整片淡入淡出')}
              <select value={clipFade}
                onChange={(e) => setClipFade(e.target.value as MotionClipFade)}
                aria-label={t('整片淡入淡出')} style={{ fontSize: 12 }}>
                <option value="none">{t('不淡入淡出')}</option>
                <option value="black">{t('黑场淡入淡出')}</option>
                <option value="white">{t('白场淡入淡出')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('图片适配')}
              <select value={imageFit}
                onChange={(e) => setImageFit(e.target.value as MotionImageFit)}
                aria-label={t('图片适配')} style={{ fontSize: 12 }}>
                <option value="crop">{t('裁剪填满')}</option>
                <option value="blur">{t('模糊背景')}</option>
                <option value="bars">{t('黑边')}</option>
              </select>
            </label>
            {imageFit === 'crop' && (
              <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                {t('裁剪焦点')}
                <select value={cropFocus}
                  onChange={(e) => setCropFocus(e.target.value as MotionCropFocus)}
                  aria-label={t('裁剪焦点')} style={{ fontSize: 12 }}>
                  <option value="center">{t('居中裁剪')}</option>
                  <option value="top">{t('靠上裁剪')}</option>
                  <option value="bottom">{t('靠下裁剪')}</option>
                  <option value="left">{t('靠左裁剪')}</option>
                  <option value="right">{t('靠右裁剪')}</option>
                </select>
              </label>
            )}
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('相机运动强度')}
              <select value={motionIntensity}
                onChange={(e) => setMotionIntensity(e.target.value as MotionIntensity)}
                aria-label={t('相机运动强度')} style={{ fontSize: 12 }}>
                <option value="subtle">{t('轻微运动')}</option>
                <option value="normal">{t('正常运动')}</option>
                <option value="strong">{t('强烈运动')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('帧率')}
              <select value={frameRate}
                onChange={(e) => setFrameRate(Number(e.target.value) as MotionFrameRate)}
                aria-label={t('帧率')} style={{ fontSize: 12 }}>
                <option value={24}>{t('24 电影感')}</option>
                <option value={30}>{t('30 正常帧率')}</option>
                <option value={60}>{t('60 流畅')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('色彩分级')}
              <select value={colorGrade}
                onChange={(e) => setColorGrade(e.target.value as MotionColorGrade)}
                aria-label={t('色彩分级')} style={{ fontSize: 12 }}>
                <option value="none">{t('原始色彩')}</option>
                <option value="vivid">{t('鲜艳色彩')}</option>
                <option value="warm">{t('暖色调')}</option>
                <option value="cool">{t('冷色调')}</option>
                <option value="mono">{t('黑白色调')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('暗角强度')}
              <select value={vignette}
                onChange={(e) => setVignette(e.target.value as MotionVignette)}
                aria-label={t('暗角强度')} style={{ fontSize: 12 }}>
                <option value="none">{t('无暗角效果')}</option>
                <option value="light">{t('轻微暗角效果')}</option>
                <option value="strong">{t('强烈暗角效果')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('胶片颗粒')}
              <select value={grain}
                onChange={(e) => setGrain(e.target.value as MotionGrain)}
                aria-label={t('胶片颗粒')} style={{ fontSize: 12 }}>
                <option value="none">{t('无颗粒效果')}</option>
                <option value="light">{t('轻微颗粒效果')}</option>
                <option value="strong">{t('强烈颗粒效果')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('播放进度条')}
              <select value={progressBar}
                onChange={(e) => setProgressBar(e.target.value as MotionProgressBar)}
                aria-label={t('播放进度条')} style={{ fontSize: 12 }}>
                <option value="none">{t('无进度条')}</option>
                <option value="bottom">{t('底部进度条')}</option>
                <option value="top">{t('顶部进度条')}</option>
              </select>
            </label>
            {progressBar !== 'none' && (
              <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                {t('进度条颜色')}
                <select value={progressBarColor}
                  onChange={(e) => setProgressBarColor(e.target.value as MotionProgressBarColor)}
                  aria-label={t('进度条颜色')} style={{ fontSize: 12 }}>
                  <option value="orange">{t('橙色进度条')}</option>
                  <option value="navy">{t('深蓝进度条')}</option>
                  <option value="white">{t('白色进度条')}</option>
                  <option value="yellow">{t('黄色进度条')}</option>
                </select>
              </label>
            )}
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('品牌边框')}
              <select value={frameBorder}
                onChange={(e) => setFrameBorder(e.target.value as MotionFrameBorder)}
                aria-label={t('品牌边框')} style={{ fontSize: 12 }}>
                <option value="none">{t('无边框')}</option>
                <option value="orange">{t('橙色边框')}</option>
                <option value="navy">{t('深蓝边框')}</option>
                <option value="white">{t('白色边框')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={flipHorizontal}
                onChange={(e) => setFlipHorizontal(e.target.checked)} />
              {t('水平翻转画面')}
              <small>{t('修正自拍镜像；字幕和标志不翻转')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('旋转画面')}
              <select value={imageRotation}
                onChange={(e) => setImageRotation(Number(e.target.value) as MotionImageRotation)}
                aria-label={t('旋转画面')} style={{ fontSize: 12 }}>
                <option value={0}>{t('不旋转画面')}</option>
                <option value={90}>{t('顺时针旋转90度')}</option>
                <option value={180}>{t('旋转180度')}</option>
                <option value={270}>{t('顺时针旋转270度')}</option>
              </select>
              <small>{t('修正横躺的手机照片；字幕和标志不旋转')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('画面明暗')}
              <select value={imageTone}
                onChange={(e) => setImageTone(e.target.value as MotionImageTone)}
                aria-label={t('画面明暗')} style={{ fontSize: 12 }}>
                <option value="none">{t('原始明暗')}</option>
                <option value="brighter">{t('提亮画面')}</option>
                <option value="darker">{t('压暗画面')}</option>
                <option value="contrast">{t('增强对比度')}</option>
              </select>
              <small>{t('修正太暗或发灰的照片；字幕和标志不受影响')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('画面锐度')}
              <select value={imageSharpness}
                onChange={(e) => setImageSharpness(e.target.value as MotionImageSharpness)}
                aria-label={t('画面锐度')} style={{ fontSize: 12 }}>
                <option value="none">{t('原始锐度')}</option>
                <option value="light">{t('轻度锐化')}</option>
                <option value="strong">{t('强力锐化')}</option>
              </select>
              <small>{t('修正模糊发软的照片；字幕和标志不受影响')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('画面降噪')}
              <select value={imageDenoise}
                onChange={(e) => setImageDenoise(e.target.value as MotionImageDenoise)}
                aria-label={t('画面降噪')} style={{ fontSize: 12 }}>
                <option value="none">{t('不降噪')}</option>
                <option value="light">{t('轻度降噪')}</option>
                <option value="strong">{t('强力降噪')}</option>
              </select>
              <small>{t('修正噪点多的照片；字幕和标志不受影响')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={sceneCounter}
                onChange={(e) => setSceneCounter(e.target.checked)} />
              {t('显示场景编号')}
              <small>{t('在左上角显示当前场景编号，例如 2/5')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('品牌文字')}
              <input type="text" value={brandText} maxLength={60}
                onChange={(e) => setBrandText(e.target.value)}
                placeholder="@premiumai.store" dir="auto"
                aria-label={t('品牌文字')} style={{ fontSize: 12, width: 150 }} />
              <small>{t('在顶部居中显示，例如账号名；留空则不显示')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('开头标题')}
              <input type="text" value={hookText} maxLength={80}
                onChange={(e) => setHookText(e.target.value)}
                placeholder={t('例如：不是会被封的账号，而是一项会一直陪着你的技能')} dir="auto"
                aria-label={t('开头标题')} style={{ fontSize: 12, width: 190 }} />
              <small>{t('仅在第一个场景居中大字显示；留空则不显示')}</small>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('结尾行动号召')}
              <input type="text" value={ctaText} maxLength={80}
                onChange={(e) => setCtaText(e.target.value)}
                placeholder={t('例如：关注我们并在 WhatsApp 上联系我们')} dir="auto"
                aria-label={t('结尾行动号召')} style={{ fontSize: 12, width: 190 }} />
              <small>{t('仅在最后一个场景字幕上方大字显示；留空则不显示')}</small>
            </label>
            <label style={{ fontSize: 12 }}>
              {t(motionScenes.length > 1 ? '每张图片时长（秒）' : '时长（秒）')}
              <input type="number" min={1} max={30} value={motionSeconds}
                onChange={(e) => setMotionSeconds(Math.min(30, Math.max(1, Number(e.target.value) || 5)))}
                style={{ width: 56, marginInlineStart: 4 }} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕大小')}
              <select value={captionSize}
                onChange={(e) => setCaptionSize(e.target.value as MotionCaptionSize)}
                aria-label={t('字幕大小')} style={{ fontSize: 12 }}>
                <option value="small">{t('小号')}</option>
                <option value="medium">{t('中号')}</option>
                <option value="large">{t('大号')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕位置')}
              <select value={captionPosition}
                onChange={(e) => setCaptionPosition(e.target.value as MotionCaptionPosition)}
                aria-label={t('字幕位置')} style={{ fontSize: 12 }}>
                <option value="bottom">{t('底部')}</option>
                <option value="middle">{t('中间')}</option>
                <option value="top">{t('顶部')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕颜色')}
              <select value={captionColor}
                onChange={(e) => setCaptionColor(e.target.value as MotionCaptionColor)}
                aria-label={t('字幕颜色')} style={{ fontSize: 12 }}>
                <option value="white">{t('白色')}</option>
                <option value="yellow">{t('黄色')}</option>
                <option value="orange">{t('橙色')}</option>
                <option value="navy">{t('深蓝色')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕描边')}
              <select value={captionOutline}
                onChange={(e) => setCaptionOutline(e.target.value as MotionCaptionOutline)}
                aria-label={t('字幕描边')} style={{ fontSize: 12 }}>
                <option value="light">{t('轻描边')}</option>
                <option value="normal">{t('正常描边')}</option>
                <option value="strong">{t('强描边')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕阴影')}
              <select value={captionShadow}
                onChange={(e) => setCaptionShadow(e.target.value as MotionCaptionShadow)}
                aria-label={t('字幕阴影')} style={{ fontSize: 12 }}>
                <option value="none">{t('无阴影')}</option>
                <option value="light">{t('轻阴影')}</option>
                <option value="strong">{t('强阴影')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={captionBoxed}
                onChange={(e) => setCaptionBoxed(e.target.checked)} />
              {t('字幕带背景框')}
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕背景框不透明度')}
              <select value={captionBoxOpacity}
                onChange={(e) => setCaptionBoxOpacity(e.target.value as MotionCaptionBoxOpacity)}
                aria-label={t('字幕背景框不透明度')} style={{ fontSize: 12 }}>
                <option value="solid">{t('实心背景框')}</option>
                <option value="semi">{t('半透明背景框')}</option>
                <option value="faint">{t('淡背景框')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕距边缘距离')}
              <select value={captionLift}
                onChange={(e) => setCaptionLift(e.target.value as MotionCaptionLift)}
                aria-label={t('字幕距边缘距离')} style={{ fontSize: 12 }}>
                <option value="normal">{t('距边缘正常')}</option>
                <option value="raised">{t('距边缘抬高')}</option>
                <option value="high">{t('距边缘更高')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕宽度')}
              <select value={captionWidth}
                onChange={(e) => setCaptionWidth(e.target.value as MotionCaptionWidth)}
                aria-label={t('字幕宽度')} style={{ fontSize: 12 }}>
                <option value="normal">{t('正常宽度')}</option>
                <option value="narrow">{t('窄字幕')}</option>
                <option value="wide">{t('宽字幕')}</option>
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('字幕对齐')}
              <select value={captionAlign}
                onChange={(e) => setCaptionAlign(e.target.value as MotionCaptionAlign)}
                aria-label={t('字幕对齐')} style={{ fontSize: 12 }}>
                <option value="center">{t('居中对齐')}</option>
                <option value="right">{t('右对齐')}</option>
                <option value="left">{t('左对齐')}</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
              {t('视频标志（可选）')}
              <select value={motionLogo} onChange={(e) => setMotionLogo(e.target.value)}
                aria-label={t('视频标志（可选）')} style={{ fontSize: 12 }}>
                <option value="">{t('无标志')}</option>
                {motionLogo && !poolImages.some((a) => a.src === motionLogo) && (
                  <option value={motionLogo}>{motionLogo.split('/').pop()}</option>
                )}
                {poolImages.map((a) => <option key={a.id} value={a.src}>{a.name}</option>)}
              </select>
            </label>
            {motionLogo && (
              <>
                <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                  {t('标志位置')}
                  <select value={logoPosition}
                    onChange={(e) => setLogoPosition(e.target.value as MotionLogoPosition)}
                    aria-label={t('标志位置')} style={{ fontSize: 12 }}>
                    <option value="top-right">{t('右上角')}</option>
                    <option value="top-left">{t('左上角')}</option>
                    <option value="bottom-right">{t('右下角')}</option>
                    <option value="bottom-left">{t('左下角')}</option>
                  </select>
                </label>
                <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                  {t('标志大小')}
                  <select value={logoSize}
                    onChange={(e) => setLogoSize(e.target.value as MotionLogoSize)}
                    aria-label={t('标志大小')} style={{ fontSize: 12 }}>
                    <option value="small">{t('小号')}</option>
                    <option value="medium">{t('中号')}</option>
                    <option value="large">{t('大号')}</option>
                  </select>
                </label>
                <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                  {t('标志不透明度 {n}%', { n: logoOpacity })}
                  <input type="range" min={10} max={100} value={logoOpacity}
                    onChange={(e) => setLogoOpacity(Number(e.target.value))} />
                </label>
              </>
            )}
          </div>
          {(() => {
            // Live preview of the burned-caption look on the chosen
            // scene still (or a neutral frame), mirroring the ASS
            // style the server renders — see caption-preview.ts.
            const preview = captionPreviewStyle({
              ratio: motionRatio, captionSize, captionPosition,
              captionBoxed, captionColor, captionOutline, captionShadow, captionBoxOpacity, captionLift, captionWidth, captionAlign,
            });
            const previewIndex = resolveCaptionPreviewSceneIndex(
              previewSceneIndex, motionScenes.length);
            const previewScene = motionScenes[previewIndex];
            const previewText = pickCaptionPreviewText(
              [previewScene?.caption], t('字幕预览示例'));
            const outline = preview.outlineColor;
            return (
              <div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <small>{t('字幕预览')}</small>
                  {motionScenes.length > 1 && (
                    <>
                      <button type="button" style={{ fontSize: 12 }}
                        disabled={previewIndex <= 0}
                        aria-label={t('上一个预览场景')}
                        onClick={() => setPreviewSceneIndex(
                          stepCaptionPreviewSceneIndex(
                            previewIndex, motionScenes.length, -1))}>
                        {t('上一个预览场景')}
                      </button>
                      <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
                        {t('预览场景')}
                        <select value={previewIndex}
                          onChange={(e) => setPreviewSceneIndex(Number(e.target.value))}
                          aria-label={t('预览场景')} style={{ fontSize: 12 }}>
                          {motionScenes.map((scene, i) => (
                            <option key={scene.id} value={i}>{t('场景 {n}', { n: i + 1 })}</option>
                          ))}
                        </select>
                      </label>
                      <span dir="ltr" style={{ fontSize: 12 }}>
                        {previewIndex + 1}/{motionScenes.length}
                      </span>
                      <button type="button" style={{ fontSize: 12 }}
                        disabled={previewIndex >= motionScenes.length - 1}
                        aria-label={t('下一个预览场景')}
                        onClick={() => setPreviewSceneIndex(
                          stepCaptionPreviewSceneIndex(
                            previewIndex, motionScenes.length, 1))}>
                        {t('下一个预览场景')}
                      </button>
                    </>
                  )}
                </div>
                <div role="img" aria-label={t('字幕预览')} style={{
                  position: 'relative', overflow: 'hidden', borderRadius: 8,
                  width: motionRatio === '9:16' ? 150 : motionRatio === '4:5' ? 190 : 240,
                  maxWidth: '100%',
                  aspectRatio: preview.aspectRatio,
                  containerType: 'inline-size',
                  background: imageFit === 'bars' && previewScene?.src
                    ? '#000'
                    : 'linear-gradient(160deg, #334155, #0f172a)',
                  margin: '4px auto 0',
                }}>
                  {previewScene?.src && imageFit === 'blur' && (
                    <img key={`blur-${previewIndex}-${previewScene.src}`}
                      src={previewScene.src} alt=""
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      style={{
                        position: 'absolute', inset: 0, width: '100%',
                        height: '100%', objectFit: 'cover',
                        filter: 'blur(18px) brightness(0.92)',
                        transform: `rotate(${imageRotation}deg) ${flipHorizontal ? 'scale(-1.15, 1.15)' : 'scale(1.15)'}`,
                      }} />
                  )}
                  {previewScene?.src && (
                    <img key={`${previewIndex}-${previewScene.src}`}
                      src={previewScene.src} alt=""
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      style={{
                      position: 'absolute', inset: 0, width: '100%',
                      height: '100%',
                      objectFit: imageFit === 'crop' ? 'cover' : 'contain',
                      objectPosition: imageFit === 'crop'
                        ? { center: '50% 50%', top: '50% 0%', bottom: '50% 100%',
                            left: '0% 50%', right: '100% 50%' }[cropFocus]
                        : '50% 50%',
                      // Approximate the render grade so the preview
                      // matches the exported look before generating.
                      filter: [
                        // Denoise approximation: a whisper of blur
                        // (the render's nlmeans keeps edges better).
                        { none: '', light: 'blur(0.4px)', strong: 'blur(0.8px)' }[imageDenoise],
                        {
                          none: '',
                          brighter: 'brightness(1.16) contrast(1.03)',
                          darker: 'brightness(0.84) contrast(1.03)',
                          contrast: 'contrast(1.18)',
                        }[imageTone],
                        IMAGE_SHARPNESS_PREVIEW_FILTERS[imageSharpness],
                        {
                          none: '',
                          vivid: 'saturate(1.35) contrast(1.06)',
                          warm: 'sepia(0.35) saturate(1.1)',
                          cool: 'hue-rotate(12deg) saturate(1.05) brightness(1.02)',
                          mono: 'grayscale(1)',
                        }[colorGrade],
                      ].filter(Boolean).join(' ') || undefined,
                      // Rotate/mirror preview matches the export;
                      // captions/logo overlays stay readable.
                      transform: imageRotation || flipHorizontal
                        ? `rotate(${imageRotation}deg)${flipHorizontal ? ' scaleX(-1)' : ''}`
                        : undefined,
                    }} />
                  )}
                  {vignette !== 'none' && (
                    <div aria-hidden style={{
                      position: 'absolute', inset: 0, pointerEvents: 'none',
                      // Approximate the render vignette (captions/logo
                      // stay above it, as in the export).
                      background: vignette === 'strong'
                        ? 'radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.75) 100%)'
                        : 'radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.45) 100%)',
                    }} />
                  )}
                  {grain !== 'none' && (
                    <div aria-hidden style={{
                      position: 'absolute', inset: 0, pointerEvents: 'none',
                      // Approximate the render grain (captions/logo
                      // stay above it, as in the export).
                      backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E\")",
                      opacity: grain === 'strong' ? 0.32 : 0.16,
                      mixBlendMode: 'overlay',
                    }} />
                  )}
                  {motionLogo && (() => {
                    const logo = logoPreviewStyle({ logoPosition, logoSize });
                    return (
                      <img src={motionLogo} alt=""
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        style={{
                          position: 'absolute', width: `${logo.widthCqw}cqw`,
                          opacity: logoOpacity / 100, pointerEvents: 'none',
                          ...(logo.top
                            ? { top: `${logo.insetCqw}cqw` }
                            : { bottom: `${logo.insetCqw}cqw` }),
                          ...(logo.right
                            ? { right: `${logo.insetCqw}cqw` }
                            : { left: `${logo.insetCqw}cqw` }),
                        }} />
                    );
                  })()}
                  <div style={{
                    position: 'absolute', inset: 0, display: 'flex',
                    alignItems: preview.alignItems,
                    justifyContent: { center: 'center', right: 'flex-end', left: 'flex-start' }[preview.textAlign] as 'center' | 'flex-end' | 'flex-start',
                    direction: 'ltr',
                    paddingBlock: `${preview.marginVCqw}cqw`,
                    paddingInline: `${preview.marginHCqw}cqw`,
                    boxSizing: 'border-box',
                  }}>
                    <span style={{
                      fontSize: `${preview.fontSizeCqw}cqw`, fontWeight: 700,
                      lineHeight: 1.3, textAlign: preview.textAlign,
                      color: preview.color, whiteSpace: 'pre-wrap',
                      ...(preview.boxColor
                        ? {
                          background: preview.boxColor,
                          padding: `${0.1 * preview.outlineEm / 0.05}em ${0.35 * preview.outlineEm / 0.05}em`,
                          boxDecorationBreak: 'clone',
                          WebkitBoxDecorationBreak: 'clone',
                          ...(preview.shadowEm
                            ? { boxShadow: `${preview.shadowEm}em ${preview.shadowEm}em 0 rgba(0,0,0,0.5)` }
                            : {}),
                        }
                        : {
                          textShadow: (() => {
                            const o = preview.outlineEm;
                            const d = Math.round(o * 0.8 * 10000) / 10000;
                            const sh = preview.shadowEm;
                            return [
                              `${o}em 0 0 ${outline}`, `-${o}em 0 0 ${outline}`,
                              `0 ${o}em 0 ${outline}`, `0 -${o}em 0 ${outline}`,
                              `${d}em ${d}em 0 ${outline}`, `-${d}em ${d}em 0 ${outline}`,
                              `${d}em -${d}em 0 ${outline}`, `-${d}em -${d}em 0 ${outline}`,
                              // Drop shadow under the outline emulation,
                              // offset down-right like the ASS Shadow.
                              ...(sh ? [`${sh}em ${sh}em 0 rgba(0,0,0,0.5)`] : []),
                            ].join(', ');
                          })(),
                        }),
                    }}>{previewText}</span>
                  </div>
                  {sceneCounter && (
                    <div aria-hidden dir="ltr" style={{
                      // Counter badge as burned top-left in the export.
                      position: 'absolute', top: '3%', insetInlineStart: '4%',
                      background: '#000', color: '#fff', fontWeight: 700,
                      fontSize: '4.5cqw', lineHeight: 1.2,
                      padding: '0.1em 0.35em', pointerEvents: 'none',
                    }}>{previewIndex + 1}/{motionScenes.length}</div>
                  )}
                  {brandText.trim() && (
                    <div aria-hidden dir="auto" style={{
                      // Brand text as burned top-center in the export.
                      position: 'absolute', top: '3%', left: 0, right: 0,
                      textAlign: 'center', color: 'rgba(255,255,255,0.75)',
                      fontWeight: 700, fontSize: '4cqw', lineHeight: 1.2,
                      textShadow: '0 0 0.12em rgba(0,0,0,0.8), 0 0.03em 0.08em rgba(0,0,0,0.8)',
                      pointerEvents: 'none',
                    }}>{brandText.trim()}</div>
                  )}
                  {hookText.trim() && previewIndex === 0 && (
                    <div aria-hidden dir="auto" style={{
                      // Hook title as burned center-screen on scene one.
                      position: 'absolute', inset: 0, display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      paddingInline: '8%', boxSizing: 'border-box',
                      pointerEvents: 'none',
                    }}>
                      <span style={{
                        background: '#000', color: '#fff', fontWeight: 700,
                        fontSize: '8.5cqw', lineHeight: 1.25, textAlign: 'center',
                        padding: '0.12em 0.3em',
                        boxDecorationBreak: 'clone',
                        WebkitBoxDecorationBreak: 'clone',
                      }}>{hookText.trim()}</span>
                    </div>
                  )}
                  {ctaText.trim() && previewIndex === motionScenes.length - 1 && (
                    <div aria-hidden dir="auto" style={{
                      // CTA as burned above the captions on the last scene.
                      position: 'absolute', bottom: '18%', left: 0, right: 0,
                      textAlign: 'center', paddingInline: '8%',
                      boxSizing: 'border-box', pointerEvents: 'none',
                    }}>
                      <span style={{
                        background: '#f97316', color: '#fff', fontWeight: 700,
                        fontSize: '6.5cqw', lineHeight: 1.25,
                        padding: '0.12em 0.3em',
                        boxDecorationBreak: 'clone',
                        WebkitBoxDecorationBreak: 'clone',
                      }}>{ctaText.trim()}</span>
                    </div>
                  )}
                  {progressBar !== 'none' && (
                    <div aria-hidden style={{
                      // Static mid-clip stand-in for the growing bar
                      // (over captions/logo, as in the export).
                      position: 'absolute', insetInlineStart: 0, width: '40%',
                      height: '0.8%', minHeight: 2,
                      background: { orange: '#f97316', navy: '#0b1f3a', white: '#ffffff', yellow: '#ffe600' }[progressBarColor], pointerEvents: 'none',
                      ...(progressBar === 'top' ? { top: 0 } : { bottom: 0 }),
                    }} />
                  )}
                  {frameBorder !== 'none' && (
                    <div aria-hidden style={{
                      position: 'absolute', inset: 0, boxSizing: 'border-box',
                      border: `1.5cqw solid ${{ orange: '#f97316', navy: '#0b1f3a', white: '#ffffff' }[frameBorder]}`,
                      pointerEvents: 'none',
                    }} />
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      <small>{t('口型同步：尚未连接任何服务，也不会在 Higgsfield 上花钱')}</small>

      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder={t('描述你想生成的内容')} aria-label={t('描述')} />
      {isMotion && (
        <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" checked={allRatios} disabled={busy}
            onChange={(e) => setAllRatios(e.target.checked)} />
          {t('渲染全部尺寸')}
          <small>{t('依次渲染 9:16、4:5、1:1、16:9；每个尺寸按名称加入素材池')}</small>
        </label>
      )}
      <button type="button" disabled={busy || !selected || (isMotion ? motionScenes.length === 0 : !prompt.trim())} onClick={() => void generate()}>
        {busy ? t('正在生成…') : t('生成')}
      </button>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
