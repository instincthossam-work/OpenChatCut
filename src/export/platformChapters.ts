/**
 * YouTube chapters generator for the export dialog's publish area.
 *
 * Scene data IS available where publishing happens: the dialog already
 * receives the timeline state, and every clip carries a name plus
 * startFrame/durationInFrames at state.fps. So chapters are derived
 * from the visual clips (the scenes) in timeline order — no separate
 * scene list needs inventing. Audio and text-overlay clips are not
 * scenes and never become chapters; clips sharing a start second
 * collapse into one chapter (the longest wins the title).
 *
 * YouTube only honours chapters when the first timestamp is 00:00,
 * there are at least 3 chapters, and every chapter lasts at least
 * 10 seconds. The first chapter is forced to 00:00; the other two
 * rules are checked, not faked: when they fail the plan is invalid,
 * `text` is empty (nothing copyable, nothing enters the publish
 * pack), and `issues` explains why in the UI language via message
 * keys. Advisory only — export is never blocked.
 */
export interface YoutubeChapter {
  /** Seconds from video start; the first chapter is always 0. */
  startSeconds: number;
  /** 'MM:SS', or 'H:MM:SS' past one hour. */
  timestamp: string;
  title: string;
  /** Until the next chapter starts; the last runs to its clip end. */
  durationSeconds: number;
}

export interface YoutubeChapterIssue {
  code: 'too_few_chapters' | 'chapter_too_short';
  messageKey: string;
  params: Record<string, string | number>;
}

export interface YoutubeChaptersPlan {
  chapters: YoutubeChapter[];
  valid: boolean;
  /** Ready-to-paste description lines; '' unless valid. */
  text: string;
  issues: YoutubeChapterIssue[];
}

export const YOUTUBE_MIN_CHAPTERS = 3;
export const YOUTUBE_MIN_CHAPTER_SECONDS = 10;

const SCENE_KINDS = new Set([
  'video', 'image', 'motion-graphic', 'gif', 'svg', 'solid', 'sequence',
]);

interface SceneClip {
  startFrame: number;
  endFrame: number;
  title: string;
}

function saneScenes(items: unknown): SceneClip[] {
  if (!Array.isArray(items)) return [];
  const scenes: SceneClip[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const clip = item as Record<string, unknown>;
    if (typeof clip.kind !== 'string' || !SCENE_KINDS.has(clip.kind)) continue;
    const start = typeof clip.startFrame === 'number' && Number.isFinite(clip.startFrame)
      ? Math.max(0, clip.startFrame)
      : null;
    const duration = typeof clip.durationInFrames === 'number'
      && Number.isFinite(clip.durationInFrames) && clip.durationInFrames > 0
      ? clip.durationInFrames
      : null;
    if (start === null || duration === null) continue;
    const title = typeof clip.name === 'string'
      ? clip.name.replace(/\s+/g, ' ').trim()
      : '';
    scenes.push({ startFrame: start, endFrame: start + duration, title });
  }
  // Timeline order; at a shared start the longest clip names the scene.
  scenes.sort((a, b) => a.startFrame - b.startFrame
    || (b.endFrame - b.startFrame) - (a.endFrame - a.startFrame));
  return scenes;
}

export function formatChapterTimestamp(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function buildYoutubeChapters(
  items: unknown,
  fps: unknown,
  options?: { fallbackTitle?: (index: number) => string },
): YoutubeChaptersPlan {
  const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : 30;
  const fallback = typeof options?.fallbackTitle === 'function'
    ? options.fallbackTitle
    : (index: number) => `مشهد ${index + 1}`;

  // Collapse clips that start in the same whole second: YouTube
  // timestamps are second-resolution, so they are one chapter.
  const starts: SceneClip[] = [];
  for (const scene of saneScenes(items)) {
    const second = Math.floor(scene.startFrame / rate);
    const previous = starts[starts.length - 1];
    if (previous && Math.floor(previous.startFrame / rate) === second) {
      previous.endFrame = Math.max(previous.endFrame, scene.endFrame);
      continue;
    }
    starts.push({ ...scene });
  }

  const chapters: YoutubeChapter[] = starts.map((scene, index) => {
    const startSeconds = index === 0 ? 0 : Math.floor(scene.startFrame / rate);
    const next = starts[index + 1];
    const endSeconds = next
      ? Math.floor(next.startFrame / rate)
      : scene.endFrame / rate;
    return {
      startSeconds,
      timestamp: formatChapterTimestamp(startSeconds),
      title: scene.title || fallback(index),
      durationSeconds: Math.max(0, endSeconds - startSeconds),
    };
  });

  const issues: YoutubeChapterIssue[] = [];
  if (chapters.length < YOUTUBE_MIN_CHAPTERS) {
    issues.push({
      code: 'too_few_chapters',
      messageKey: 'YouTube 章节至少需要 3 个，当前只有 {count} 个。',
      params: { count: chapters.length },
    });
  }
  for (const chapter of chapters) {
    if (chapter.durationSeconds < YOUTUBE_MIN_CHAPTER_SECONDS - 1e-6) {
      issues.push({
        code: 'chapter_too_short',
        messageKey: '章节「{title}」只有 {seconds} 秒，YouTube 要求每章至少 10 秒。',
        params: {
          title: chapter.title,
          seconds: Math.round(chapter.durationSeconds * 10) / 10,
        },
      });
    }
  }

  const valid = issues.length === 0;
  return {
    chapters,
    valid,
    text: valid
      ? chapters.map((chapter) => `${chapter.timestamp} ${chapter.title}`).join('\n')
      : '',
    issues,
  };
}
