import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  type Prompt,
} from '@modelcontextprotocol/sdk/types.js';
import { localized, type UiLocale } from '../ui-locale.ts';

// MCP prompts are picked by the user in their external agent client, so the
// descriptions and the prompt text follow the interface language (UI_LOCALE)
// instead of always being Chinese. Chinese stays byte-identical for zh;
// Italian/Russian fall back to English via localized().
type LocalizedText = { zh: string; en: string; ar: string };

interface PromptDef {
  name: string;
  description: LocalizedText;
  arguments: { name: string; description: LocalizedText; required: boolean }[];
  // Template with {topic} / {track} / {format} placeholders. generate-script
  // has no entry here: its text embeds the topic inline (see below).
  text?: LocalizedText;
}

const PROMPT_DEFS: PromptDef[] = [
  {
    name: 'create-short-video',
    description: {
      zh: '把当前工程剪成节奏紧凑的竖屏短视频（钩子、推进、高潮、收尾）。',
      en: 'Cut the current project into a tight vertical short (hook, build, climax, ending).',
      ar: 'قصّ المشروع الحالي إلى فيديو عمودي قصير محكم الإيقاع (خطّاف، تصعيد، ذروة، خاتمة).',
    },
    arguments: [{
      name: 'topic',
      description: { zh: '主题/重点（可选）', en: 'Topic / focus (optional)', ar: 'الموضوع / محور التركيز (اختياري)' },
      required: false,
    }],
    text: {
      zh: '请把当前时间线剪成节奏紧凑的竖屏短视频：先梳理素材，确定钩子、推进、高潮和收尾，再执行剪辑、配乐、字幕与发布前检查。主题：{topic}。',
      en: 'Cut the current timeline into a tight vertical short: first review the media and decide the hook, build, climax and ending, then edit, add music and captions, and run a pre-publish check. Topic: {topic}.',
      ar: 'قصّ الخط الزمني الحالي إلى فيديو عمودي قصير محكم الإيقاع: راجع الوسائط أولًا وحدّد الخطّاف والتصعيد والذروة والخاتمة، ثم نفّذ المونتاج والموسيقى والترجمة المصاحبة وفحص ما قبل النشر. الموضوع: {topic}.',
    },
  },
  {
    name: 'transcribe-and-caption',
    description: {
      zh: '转写时间线上的音频/视频片段并生成字幕（无音轨片段自动跳过）。',
      en: 'Transcribe the audio/video clips on the timeline and generate captions (clips without an audio track are skipped).',
      ar: 'فرّغ مقاطع الصوت/الفيديو على الخط الزمني وولّد ترجمة مصاحبة (تُتخطّى المقاطع بلا مسار صوتي).',
    },
    arguments: [{
      name: 'track',
      description: { zh: '轨道别名，默认音频轨', en: 'Track alias, defaults to the audio track', ar: 'اسم المسار، والافتراضي مسار الصوت' },
      required: false,
    }],
    text: {
      zh: '请转写 {track} 轨道的音频/视频片段并生成字幕；没有音轨的片段跳过即可，完成后汇报哪些片段跳过了。',
      en: 'Transcribe the audio/video clips on track {track} and generate captions; skip clips without an audio track, and report which clips were skipped when done.',
      ar: 'فرّغ مقاطع الصوت/الفيديو على المسار {track} وولّد ترجمة مصاحبة؛ تخطَّ المقاطع بلا مسار صوتي، وأبلغ عن المقاطع المتخطّاة عند الانتهاء.',
    },
  },
  {
    name: 'add-background-music',
    description: {
      zh: '为当前时间线匹配并放置合适的背景音乐，做响度标准化。',
      en: 'Match and place suitable background music on the current timeline, with loudness normalization.',
      ar: 'طابِق وضع موسيقى خلفية مناسبة على الخط الزمني الحالي، مع توحيد مستوى الصوت.',
    },
    arguments: [{
      name: 'mood',
      description: { zh: '情绪方向（可选）', en: 'Mood direction (optional)', ar: 'اتجاه المزاج (اختياري)' },
      required: false,
    }],
    text: {
      zh: '请为当前时间线选择并放置合适的背景音乐，标准化到约 -14 LUFS，并确保不与口播冲突。',
      en: 'Choose and place suitable background music on the current timeline, normalize it to about -14 LUFS, and make sure it does not clash with the voiceover.',
      ar: 'اختر وضع موسيقى خلفية مناسبة على الخط الزمني الحالي، وحّد مستواها إلى نحو ‎-14 LUFS، وتأكد أنها لا تتعارض مع التعليق الصوتي.',
    },
  },
  {
    name: 'generate-script',
    description: {
      zh: '按当前素材写解说词/口播稿，并规划分镜。',
      en: 'Write a narration / voiceover script from the current media and plan the storyboard.',
      ar: 'اكتب نص تعليق/إلقاء من الوسائط الحالية وخطّط للمشاهد.',
    },
    arguments: [{
      name: 'topic',
      description: { zh: '主题', en: 'Topic', ar: 'الموضوع' },
      required: true,
    }],
  },
  {
    name: 'export-project',
    description: {
      zh: '导出当前工程为成片（MP4），并报告导出历史。',
      en: 'Export the current project as a finished video (MP4) and report the export history.',
      ar: 'صدّر المشروع الحالي فيديو نهائيًا (MP4) وأبلغ عن سجل التصدير.',
    },
    arguments: [{
      name: 'format',
      description: { zh: 'mp4 / prores（默认 mp4）', en: 'mp4 / prores (default mp4)', ar: 'mp4 / prores (الافتراضي mp4)' },
      required: false,
    }],
    text: {
      zh: '请导出当前工程为成片（{format}），导出前检查素材完整性，完成后报告导出历史与文件位置。',
      en: 'Export the current project as a finished video ({format}); check media integrity before exporting, then report the export history and file location.',
      ar: 'صدّر المشروع الحالي فيديو نهائيًا ({format})؛ تحقق من سلامة الوسائط قبل التصدير، ثم أبلغ عن سجل التصدير وموقع الملف.',
    },
  },
  {
    name: 'clean-up-draft',
    description: {
      zh: '检查时间线：删除填充词、静音停顿，收紧空隙。',
      en: 'Check the timeline: remove filler words and silent pauses, and tighten the gaps.',
      ar: 'افحص الخط الزمني: احذف كلمات الحشو والوقفات الصامتة وضيّق الفجوات.',
    },
    arguments: [],
    text: {
      zh: '请检查当前时间线：删除口播中的填充词、删除静音停顿并收紧空隙，保持字幕与画面同步。',
      en: 'Check the current timeline: remove filler words from the voiceover, delete silent pauses and tighten the gaps, keeping captions in sync with the picture.',
      ar: 'افحص الخط الزمني الحالي: احذف كلمات الحشو من التعليق الصوتي، واحذف الوقفات الصامتة وضيّق الفجوات، مع إبقاء الترجمة المصاحبة متزامنة مع الصورة.',
    },
  },
];

const CURRENT_MEDIA: LocalizedText = { zh: '当前素材', en: 'the current media', ar: 'الوسائط الحالية' };
const DEFAULT_FORMAT: LocalizedText = { zh: '默认 MP4', en: 'MP4 by default', ar: 'MP4 افتراضيًا' };
const MOOD_SUFFIX: Record<'zh' | 'en' | 'ar', (mood: string) => string> = {
  zh: (mood) => `（氛围：${mood}）`,
  en: (mood) => ` (Mood: ${mood})`,
  ar: (mood) => ` (الأجواء: ${mood})`,
};

function pick(text: LocalizedText, locale?: UiLocale): string {
  return localized(text, locale);
}

export function listMcpPrompts(locale?: UiLocale): Prompt[] {
  return PROMPT_DEFS.map((def) => ({
    name: def.name,
    description: pick(def.description, locale),
    arguments: def.arguments.map((arg) => ({
      name: arg.name,
      description: pick(arg.description, locale),
      required: arg.required,
    })),
  }));
}

export function getMcpPrompt(
  name: string,
  args: Record<string, unknown> = {},
  locale?: UiLocale,
): { description: string; text: string } {
  const def = PROMPT_DEFS.find((prompt) => prompt.name === name);
  if (!def) throw new Error(`Unknown prompt ${name}`);
  const arg = (key: string) => (typeof args[key] === 'string' ? (args[key] as string).trim() : '');
  const topic = arg('topic');
  const track = arg('track');
  const mood = arg('mood');
  const format = arg('format');
  const template = name === 'generate-script'
    ? pick({
      zh: `请围绕「${topic}」写一段解说词/口播稿：先明确结构（开头钩子、主体要点、结尾行动引导），再规划与素材匹配的分镜。`,
      en: `Write a narration / voiceover script about "${topic}": first set the structure (opening hook, main points, closing call to action), then plan a storyboard that matches the media.`,
      ar: `اكتب نص تعليق/إلقاء حول «${topic}»: حدّد البنية أولًا (خطّاف افتتاحي، نقاط رئيسية، دعوة ختامية لاتخاذ إجراء)، ثم خطّط لمشاهد تناسب الوسائط.`,
    }, locale)
    : pick(def.text!, locale);
  let text = template
    .replace(/\{topic\}/g, topic || pick(CURRENT_MEDIA, locale))
    .replace(/\{track\}/g, track || 'A1')
    .replace(/\{format\}/g, format || pick(DEFAULT_FORMAT, locale));
  if (mood) {
    text += localized({ zh: MOOD_SUFFIX.zh(mood), en: MOOD_SUFFIX.en(mood), ar: MOOD_SUFFIX.ar(mood) }, locale);
  }
  return { description: pick(def.description, locale), text };
}

export function registerMcpPrompts(server: Server): void {
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: listMcpPrompts() }));
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const { description, text } = getMcpPrompt(request.params.name, request.params.arguments ?? {});
    return {
      description,
      messages: [{ role: 'user', content: { type: 'text', text } }],
    };
  });
}
