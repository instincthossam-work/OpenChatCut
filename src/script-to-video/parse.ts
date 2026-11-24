// Strict JSON parsing + repair of the LLM script reply, and the plain-text
// scene splitter used for verbatim scripts / unparseable replies (pure).
import type { ScriptPlan, ScriptScene } from './types';
import { countWords } from './prompt';

const MAX_NARRATION_CHARS = 1200;
const MAX_KEYWORDS = 4;
const DEFAULT_KEYWORDS = ['abstract background'];

function stripFences(text: string): string {
  const fenced = /```(?:json|JSON)?\s*([\s\S]*?)```/u.exec(text);
  return (fenced ? fenced[1] : text).replace(/^\uFEFF/u, '').trim();
}

/**
 * Cut the first JSON value out of `text` and make it parseable: raw newlines
 * inside strings are escaped, trailing commas dropped, and a reply truncated
 * mid-object (output-token limit) is closed. Returns null without any `{`/`[`.
 */
export function extractJsonCandidate(text: string): string | null {
  const source = stripFences(text);
  const start = source.search(/[{[]/u);
  if (start < 0) return null;
  const stack: string[] = [];
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i]!;
    if (inString) {
      if (escaped) { escaped = false; out += ch; continue; }
      if (ch === '\\') { escaped = true; out += ch; continue; }
      if (ch === '"') { inString = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === '{' || ch === '[') { stack.push(ch === '{' ? '}' : ']'); out += ch; continue; }
    if (ch === '}' || ch === ']') {
      if (stack.length && stack[stack.length - 1] === ch) stack.pop();
      out += ch;
      if (!stack.length) break;
      continue;
    }
    out += ch;
  }
  if (escaped) out = out.slice(0, -1);
  if (inString) out += '"';
  // A truncated reply can stop after a key or a colon: drop the dangling tail.
  out = out.replace(/,\s*"[^"]*"\s*:?\s*$/u, '').replace(/[,:]\s*$/u, '');
  while (stack.length) out += stack.pop();
  return out.replace(/,(\s*[}\]])/gu, '$1');
}

function parseLoose(candidate: string): unknown {
  try { return JSON.parse(candidate); } catch { /* try repairs below */ }
  const smart = candidate.replace(/[\u201C\u201D\u201E\u00AB\u00BB]/gu, '"');
  try { return JSON.parse(smart); } catch { /* fall through */ }
  // Single-quoted keys/strings ({'narration': '...'}) from some local models.
  const single = smart.replace(/'([^'\\\n]*)'(\s*[:,}\]])/gu, '"$1"$2');
  try { return JSON.parse(single); } catch { return undefined; }
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const pick = (row: Record<string, unknown>, keys: string[]): unknown => {
  for (const key of keys) if (row[key] !== undefined) return row[key];
  return undefined;
};

/** Narration cleanup: drop bracketed stage directions, labels, emojis/hashtags; collapse spaces. */
export function cleanNarration(text: string): string {
  return text
    .replace(/\[[^\]]*\]/gu, ' ')
    .replace(/^\s*(?:narrator|voice ?over|vo|الراوي|المعلق|راوي)\s*[:：]\s*/iu, '')
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, MAX_NARRATION_CHARS);
}

/** English stock keywords only (Arabic queries match poorly on Pexels/Pixabay). */
export function cleanKeywords(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,،;|]/u) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of list) {
    const keyword = str(entry).toLowerCase().replace(/[^a-z0-9 '-]/gu, ' ').replace(/\s+/gu, ' ').trim();
    if (keyword.length < 2 || seen.has(keyword)) continue;
    seen.add(keyword);
    out.push(keyword.slice(0, 60));
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

function normalizeScene(raw: unknown): ScriptScene | null {
  if (typeof raw === 'string') {
    const narration = cleanNarration(raw);
    return narration ? { narration, keywords: [] } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const narration = cleanNarration(str(pick(row, ['narration', 'text', 'voiceover', 'voice_over', 'script', 'line', 'content'])));
  if (!narration) return null;
  const keywords = cleanKeywords(pick(row, ['keywords', 'search_terms', 'searchTerms', 'stock_keywords', 'keyword', 'tags']));
  const visual = str(pick(row, ['visual', 'image_prompt', 'imagePrompt', 'visualDescription', 'visual_description', 'shot'])).replace(/\s+/gu, ' ').trim();
  const title = cleanNarration(str(pick(row, ['title', 'onScreenTitle', 'on_screen_title', 'heading', 'caption']))).slice(0, 60);
  return {
    narration,
    keywords,
    ...(visual ? { visual: visual.slice(0, 300) } : {}),
    ...(title ? { title } : {}),
  };
}

/** Fill missing keywords from the visual line, then from the plan's other scenes. */
function withKeywords(scenes: ScriptScene[]): ScriptScene[] {
  const pool = scenes.flatMap((scene) => scene.keywords);
  return scenes.map((scene) => {
    if (scene.keywords.length) return scene;
    const fromVisual = scene.visual ? cleanKeywords([scene.visual.split(/\s+/u).slice(0, 4).join(' ')]) : [];
    return { ...scene, keywords: fromVisual.length ? fromVisual : pool.length ? [pool[0]!] : [...DEFAULT_KEYWORDS] };
  });
}

/** Shape-tolerant plan from parsed JSON: an object with scenes, or a bare scene array. */
export function planFromJson(value: unknown, fallbackTitle: string): ScriptPlan | null {
  const root = Array.isArray(value) ? { scenes: value } : value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!root) return null;
  const rawScenes = pick(root, ['scenes', 'Scenes', 'items', 'segments', 'script']);
  if (!Array.isArray(rawScenes)) return null;
  const scenes = rawScenes.map(normalizeScene).filter((scene): scene is ScriptScene => scene !== null);
  if (!scenes.length) return null;
  const title = cleanNarration(str(pick(root, ['title', 'videoTitle', 'video_title', 'name']))).slice(0, 80) || fallbackTitle;
  return { title, scenes: withKeywords(scenes) };
}

export type ParsedReply =
  | { ok: true; plan: ScriptPlan; repaired: boolean }
  | { ok: false; reason: 'no_json' | 'invalid_json' | 'no_scenes' };

/** Parse the model reply into a plan; `repaired` says a candidate needed fixing. */
export function parseScriptReply(reply: string, fallbackTitle: string): ParsedReply {
  const candidate = extractJsonCandidate(reply);
  if (!candidate) return { ok: false, reason: 'no_json' };
  let repaired = false;
  let value: unknown;
  try {
    value = JSON.parse(stripFences(reply));
  } catch {
    repaired = true;
    value = parseLoose(candidate);
  }
  if (value === undefined) return { ok: false, reason: 'invalid_json' };
  const plan = planFromJson(value, fallbackTitle);
  return plan ? { ok: true, plan, repaired } : { ok: false, reason: 'no_scenes' };
}

/** Sentence split on Arabic/Latin terminators and line breaks. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\r/gu, '')
    .split(/(?<=[.!?؟…])\s+|\n+/u)
    .map((sentence) => cleanNarration(sentence))
    .filter(Boolean);
}

/** Distribute sentences into at most `sceneCount` scenes of balanced word counts. */
export function splitIntoScenes(text: string, sceneCount: number): string[] {
  let sentences = splitSentences(text);
  if (!sentences.length) return [];
  if (sentences.length < sceneCount) {
    // Few, long sentences (no punctuation): cut them into word chunks instead.
    const chunk = Math.max(3, Math.ceil(countWords(sentences.join(' ')) / sceneCount));
    sentences = sentences.flatMap((sentence) => {
      const words = sentence.split(/\s+/u);
      const pieces: string[] = [];
      for (let i = 0; i < words.length; i += chunk) pieces.push(words.slice(i, i + chunk).join(' '));
      return pieces;
    });
  }
  const buckets = Math.max(1, Math.min(Math.round(sceneCount), sentences.length));
  const total = sentences.reduce((sum, sentence) => sum + countWords(sentence), 0);
  const target = total / buckets;
  const scenes: string[] = [];
  let current: string[] = [];
  let cumulative = 0;
  sentences.forEach((sentence, index) => {
    current.push(sentence);
    cumulative += countWords(sentence);
    const remainingSentences = sentences.length - index - 1;
    const remainingBuckets = buckets - scenes.length - 1;
    // Close a scene once the running total reaches its share (a quarter early is fine),
    // or when every remaining scene still needs one sentence of its own.
    const full = cumulative >= target * (scenes.length + 1) - target / 4;
    if (remainingBuckets > 0 && (full || remainingSentences === remainingBuckets)) {
      scenes.push(current.join(' '));
      current = [];
    }
  });
  if (current.length) scenes.push(current.join(' '));
  return scenes;
}

/** Verbatim plan: the user's own text, split into scenes, keywords from the topic line. */
export function verbatimPlan(text: string, sceneCount: number, keywords: string[] = []): ScriptPlan {
  const narrations = splitIntoScenes(text, sceneCount);
  const firstLine = cleanNarration(text.split(/\n/u)[0] ?? '').slice(0, 60);
  const kw = keywords.length ? keywords : [...DEFAULT_KEYWORDS];
  return { title: firstLine || 'فيديو', scenes: narrations.map((narration) => ({ narration, keywords: kw })) };
}
