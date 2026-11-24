import type { AgentToolSchema } from '../../tool-schema';
import { ARABIC_CAPTION_TEMPLATES } from '../../../captions/styles';

export const SCRIPT_TO_VIDEO_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'create_video_from_topic',
    description: [
      'Script → Video: build a complete faceless short from a topic in ONE call and open it as a NEW sequence.',
      'Pipeline: Egyptian-Arabic script split into scenes (or your own `scenes`) → free Edge TTS per scene → visuals per scene',
      '(stock footage when a stock key is set, else AI images when an image route is ready, else offline colour title cards) →',
      'Arabic word-synced captions from the TTS word boundaries (no transcription pass) → optional low-volume background music.',
      'The whole assembly is one undo step. Takes from ~30 s (stock/offline) to several minutes (AI images, ~1 min each);',
      'progress is streamed. Requires the user\'s Edge TTS risk acknowledgement (Settings → Voice → Edge TTS) unless voiceover=false;',
      'on code "voice_not_acknowledged" tell the user to tick it there, do not retry.',
      'Pass `scenes` when you already wrote the script (skips the extra LLM call). Keep each narration to spoken Egyptian Arabic.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        topic: { type: 'string', minLength: 1, maxLength: 4000, description: 'Video topic (any language; narration is written in Egyptian Arabic), or the full script when scriptMode=verbatim.' },
        durationSeconds: { type: 'number', minimum: 10, maximum: 180, description: 'Target length in seconds (default 60; typical 30/60/90).' },
        aspect: { type: 'string', enum: ['9:16', '16:9', '1:1'], description: 'Canvas of the new sequence (default 9:16).' },
        voice: { type: 'string', description: 'Edge voice id (default ar-EG-SalmaNeural; male: ar-EG-ShakirNeural).' },
        visualSource: { type: 'string', enum: ['auto', 'stock', 'ai-image', 'offline'], description: 'auto = stock → AI image → offline cards per scene (default).' },
        scriptMode: { type: 'string', enum: ['generate', 'verbatim'], description: 'generate (default) writes the script; verbatim narrates `topic` as given.' },
        sceneCount: { type: 'number', minimum: 2, maximum: 12, description: 'Scene count (default from duration: 30 s → 4, 60 s → 6, 90 s → 9).' },
        captionStyle: { type: 'string', enum: [...ARABIC_CAPTION_TEMPLATES], description: 'Arabic caption preset (default ar-karaoke).' },
        backgroundMusic: { type: 'boolean', description: 'Add the bundled music bed at low volume (default true).' },
        voiceover: { type: 'boolean', description: 'false = no TTS (captions on estimated timing); default true.' },
        speed: { type: 'number', minimum: 0.5, maximum: 2, description: 'TTS speed (default 1).' },
        name: { type: 'string', maxLength: 80, description: 'Name of the new sequence (default: the script title).' },
        scenes: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          description: 'Optional pre-written script. Each scene: narration (spoken Arabic), keywords (2-4 ENGLISH stock search terms), optional visual (English image prompt) and title (short on-screen Arabic title).',
          items: {
            type: 'object',
            properties: {
              narration: { type: 'string', minLength: 1 },
              keywords: { type: 'array', items: { type: 'string' }, maxItems: 4 },
              visual: { type: 'string' },
              title: { type: 'string' },
            },
            required: ['narration'],
          },
        },
      },
      required: ['topic'],
    },
  },
];

export const SCRIPT_TO_VIDEO_TOOL_NAMES = new Set(SCRIPT_TO_VIDEO_TOOL_SCHEMAS.map((tool) => tool.name));
