import { downloadBlob } from '../export/exportFiles';
import {
  exportMotionDraftFile, exportMotionDraftLibraryFile, motionDraftFileName,
  type MotionDraft, type NamedMotionDraft,
} from './motion-draft';
import type { MotionSceneDraft } from './motion-scenes';
import { buildMotionSrt } from './motion-srt';

interface MotionDownload {
  name: string;
  blob: Blob;
}

export function draftDownload(name: string, draft: MotionDraft): MotionDownload {
  return {
    name: motionDraftFileName(name),
    blob: new Blob([exportMotionDraftFile(name, draft)], { type: 'application/json' }),
  };
}

export function libraryDownload(library: NamedMotionDraft[]): MotionDownload {
  return {
    name: 'openchatcut-drafts.json',
    blob: new Blob([exportMotionDraftLibraryFile(library)], { type: 'application/json' }),
  };
}

/** UTF-8 BOM keeps Arabic sidecar subtitles readable in Windows players. */
export function srtDownload(name: string, scenes: MotionSceneDraft[], seconds: number): MotionDownload | null {
  const srt = buildMotionSrt(scenes, seconds);
  if (!srt) return null;
  return {
    name: motionDraftFileName(name).replace(/\.json$/, '.srt'),
    blob: new Blob(['\uFEFF', srt], { type: 'text/plain;charset=utf-8' }),
  };
}

export function downloadMotionFile(file: MotionDownload | null): void {
  if (file) downloadBlob(file.blob, file.name);
}
