// Unified Studio catalog: one surface over the generation providers OpenChatCut
// already ships. Source/cost badges are shown BEFORE generating; paid-API entries
// are disabled by default (paidEnabled=false) until the user opts in explicitly.
// No provider is called from here — this module is pure data + selection logic.
import { FAL_MODELS } from './fal-models';

export type StudioKind = 'image' | 'video' | 'voice' | 'music';
export type StudioSource = 'subscription' | 'free' | 'paid';

export interface StudioEntry {
  id: string;
  label: string;
  kind: StudioKind;
  provider: string;
  source: StudioSource;
  /** Human cost note shown on the badge, e.g. 'subscription', 'free', 'paid API'. */
  costNote: string;
  /** Route argument understood by existing generate flows (model/provider id). */
  route: string;
  falModel?: string;
  enabledByDefault: boolean;
}

const entry = (e: Omit<StudioEntry, 'enabledByDefault'>): StudioEntry => ({
  ...e,
  enabledByDefault: e.source !== 'paid',
});

export const STUDIO_CATALOG: readonly StudioEntry[] = [
  // Subscription / free first — the default surface.
  entry({ id: 'agy-image', label: 'Antigravity Image (Google AI Pro)', kind: 'image', provider: 'Antigravity', source: 'subscription', costNote: 'subscription', route: 'agy' }),
  entry({ id: 'motion-local', label: 'فيديو حركي محلي (صور + حركة كاميرا + صوت + ترجمة)', kind: 'video', provider: 'Local ffmpeg', source: 'free', costNote: 'free', route: 'motion-local' }),
  entry({ id: 'edge-tts', label: 'Edge TTS Voice', kind: 'voice', provider: 'Microsoft Edge TTS', source: 'free', costNote: 'free', route: 'edge' }),
  // Paid API routes already integrated; off by default.
  entry({ id: 'gpt-image-2-direct', label: 'GPT Image 2', kind: 'image', provider: 'OpenAI', source: 'paid', costNote: 'paid API', route: 'gpt-image-2' }),
  entry({ id: 'minimax-image-01', label: 'MiniMax Image-01', kind: 'image', provider: 'MiniMax', source: 'paid', costNote: 'paid API', route: 'image-01' }),
  entry({ id: 'grok-imagine', label: 'Grok Imagine', kind: 'image', provider: 'xAI Grok', source: 'paid', costNote: 'paid API', route: 'grok-imagine' }),
  entry({ id: 'seedance2', label: 'Seedance 2', kind: 'video', provider: 'BytePlus Seedance', source: 'paid', costNote: 'paid API', route: 'seedance2' }),
  entry({ id: 'kling', label: 'Kling', kind: 'video', provider: 'Kling', source: 'paid', costNote: 'paid API', route: 'kling' }),
  entry({ id: 'hailuo', label: 'Hailuo (MiniMax)', kind: 'video', provider: 'MiniMax', source: 'paid', costNote: 'paid API', route: 'hailuo' }),
  entry({ id: 'grok-imagine-video', label: 'Grok Imagine Video', kind: 'video', provider: 'xAI Grok', source: 'paid', costNote: 'paid API', route: 'grok-imagine-video' }),
  entry({ id: 'ofox-video', label: 'OFox Video', kind: 'video', provider: 'OFox', source: 'paid', costNote: 'paid API', route: 'ofox' }),
  entry({ id: 'mureka-music', label: 'Mureka Music', kind: 'music', provider: 'Mureka', source: 'paid', costNote: 'paid API', route: 'mureka' }),
  entry({ id: 'minimax-music', label: 'MiniMax Music', kind: 'music', provider: 'MiniMax', source: 'paid', costNote: 'paid API', route: 'minimax' }),
  entry({ id: 'sonilo-music', label: 'Sonilo Soundtrack', kind: 'music', provider: 'Sonilo', source: 'paid', costNote: 'paid API', route: 'sonilo' }),
  entry({ id: 'elevenlabs-voice', label: 'ElevenLabs Voice', kind: 'voice', provider: 'ElevenLabs', source: 'paid', costNote: 'paid API', route: 'elevenlabs' }),
  // Every curated Fal model, unified into the same catalog.
  ...FAL_MODELS.map((m) => entry({
    id: `fal-${m.id}`, label: m.label, kind: m.kind, provider: 'Fal',
    source: 'paid', costNote: 'paid API', route: 'fal', falModel: m.id,
  })),
];

export interface StudioFilter { kind?: StudioKind; paidEnabled?: boolean }

export function studioEntries(filter: StudioFilter = {}): StudioEntry[] {
  return STUDIO_CATALOG.filter((e) =>
    (!filter.kind || e.kind === filter.kind) &&
    (filter.paidEnabled || e.enabledByDefault));
}

/** Default pick for a kind: subscription/free first, never paid unless enabled. */
export function defaultStudioEntry(kind: StudioKind, paidEnabled = false): StudioEntry | undefined {
  const list = studioEntries({ kind, paidEnabled });
  return list.find((e) => e.source === 'subscription')
    ?? list.find((e) => e.source === 'free')
    ?? list[0];
}

export function badgeFor(e: StudioEntry): { source: StudioSource; labelKey: string } {
  return {
    source: e.source,
    labelKey: e.source === 'subscription' ? 'اشتراك' : e.source === 'free' ? 'مجاني' : 'مدفوع',
  };
}

// Arabic Cinema presets: prompt-modifier data (camera / lens / light / movement),
// Arabic-first labels with English prompt suffixes models understand.
export interface CinemaPreset {
  id: string;
  labelAr: string;
  labelEn: string;
  group: 'camera' | 'lens' | 'light' | 'movement';
  promptSuffix: string;
}

export const CINEMA_PRESETS: readonly CinemaPreset[] = [
  { id: 'cam-arri', labelAr: 'كاميرا سينمائية', labelEn: 'Cinema camera', group: 'camera', promptSuffix: 'shot on ARRI Alexa, cinematic color science' },
  { id: 'cam-phone', labelAr: 'تصوير موبايل واقعي', labelEn: 'Realistic phone', group: 'camera', promptSuffix: 'shot on smartphone, natural realistic look' },
  { id: 'lens-35', labelAr: 'عدسة ٣٥مم', labelEn: '35mm lens', group: 'lens', promptSuffix: '35mm lens, natural perspective' },
  { id: 'lens-85', labelAr: 'بورتريه ٨٥مم', labelEn: '85mm portrait', group: 'lens', promptSuffix: '85mm portrait lens, shallow depth of field, creamy bokeh' },
  { id: 'lens-wide', labelAr: 'زاوية واسعة', labelEn: 'Wide angle', group: 'lens', promptSuffix: 'wide-angle lens, expansive composition' },
  { id: 'light-golden', labelAr: 'إضاءة ذهبية', labelEn: 'Golden hour', group: 'light', promptSuffix: 'golden hour lighting, warm rim light' },
  { id: 'light-neon', labelAr: 'نيون ليلي', labelEn: 'Night neon', group: 'light', promptSuffix: 'night neon lighting, moody contrast' },
  { id: 'light-studio', labelAr: 'إضاءة استوديو', labelEn: 'Studio light', group: 'light', promptSuffix: 'soft studio lighting, clean background' },
  { id: 'move-dolly', labelAr: 'اقتراب بطيء', labelEn: 'Slow dolly in', group: 'movement', promptSuffix: 'slow dolly-in camera movement' },
  { id: 'move-orbit', labelAr: 'دوران حول الهدف', labelEn: 'Orbit', group: 'movement', promptSuffix: 'smooth orbiting camera movement around subject' },
  { id: 'move-handheld', labelAr: 'يدوي واقعي', labelEn: 'Handheld', group: 'movement', promptSuffix: 'handheld camera, subtle natural shake' },
  { id: 'move-static', labelAr: 'ثابت', labelEn: 'Static', group: 'movement', promptSuffix: 'locked-off static shot' },
];

export function applyPresets(
  prompt: string,
  presets: readonly { id: string; promptSuffix: string }[],
  presetIds: readonly string[],
): string {
  const suffixes = presets.filter((p) => presetIds.includes(p.id)).map((p) => p.promptSuffix);
  const base = prompt.trim().replace(/[.\s]+$/, '');
  return suffixes.length ? `${base}. ${suffixes.join(', ')}.` : base;
}

export function applyCinemaPresets(prompt: string, presetIds: readonly string[]): string {
  return applyPresets(prompt, CINEMA_PRESETS, presetIds);
}

// Arabic marketing presets: social/ad formats Egyptian creators actually ship.
// Same contract as cinema presets — Arabic labels, English prompt suffixes.
export interface MarketingPreset {
  id: string;
  labelAr: string;
  labelEn: string;
  group: 'hook' | 'format' | 'cta';
  promptSuffix: string;
}

export const MARKETING_PRESETS: readonly MarketingPreset[] = [
  { id: 'mkt-hook-shock', labelAr: 'هوك صادم', labelEn: 'Shock hook', group: 'hook', promptSuffix: 'scroll-stopping first frame, bold subject close-up, high contrast, curiosity gap' },
  { id: 'mkt-hook-question', labelAr: 'هوك سؤال', labelEn: 'Question hook', group: 'hook', promptSuffix: 'presenter looking at camera asking a question, expressive gesture, clean background for Arabic caption' },
  { id: 'mkt-ugc', labelAr: 'UGC طبيعي', labelEn: 'Natural UGC', group: 'format', promptSuffix: 'authentic user-generated style, phone selfie angle, natural home lighting, unscripted feel' },
  { id: 'mkt-product-hero', labelAr: 'منتج بطل', labelEn: 'Product hero', group: 'format', promptSuffix: 'product hero shot on clean backdrop, dramatic rim light, premium commercial look, copy space above' },
  { id: 'mkt-before-after', labelAr: 'قبل / بعد', labelEn: 'Before / after', group: 'format', promptSuffix: 'split-screen before and after comparison, same angle and lighting, clear transformation' },
  { id: 'mkt-testimonial', labelAr: 'شهادة عميل', labelEn: 'Testimonial', group: 'format', promptSuffix: 'happy customer testimonial framing, medium close-up, trustworthy warm light, lower-third space' },
  { id: 'mkt-tutorial', labelAr: 'شرح خطوة بخطوة', labelEn: 'Step tutorial', group: 'format', promptSuffix: 'clear tutorial framing, hands demonstrating step by step, bright even light, space for step captions' },
  { id: 'mkt-unboxing', labelAr: 'فتح علبة', labelEn: 'Unboxing', group: 'format', promptSuffix: 'unboxing top-down shot, hands opening premium packaging, anticipation, crisp detail' },
  { id: 'mkt-vertical', labelAr: 'عمودي 9:16', labelEn: 'Vertical 9:16', group: 'format', promptSuffix: 'vertical 9:16 composition, subject centered, safe zones top and bottom for captions' },
  { id: 'mkt-cta-follow', labelAr: 'دعوة متابعة', labelEn: 'Follow CTA', group: 'cta', promptSuffix: 'presenter pointing down toward follow button area, friendly smile, end-card composition' },
  { id: 'mkt-cta-offer', labelAr: 'عرض وسعر', labelEn: 'Offer / price', group: 'cta', promptSuffix: 'bold offer composition with empty price-badge area, urgent sale energy, clean typography space' },
  { id: 'mkt-cta-whatsapp', labelAr: 'تواصل واتساب', labelEn: 'WhatsApp CTA', group: 'cta', promptSuffix: 'friendly presenter holding phone, chat-order mood, clear space for contact caption' },
];

export function applyMarketingPresets(prompt: string, presetIds: readonly string[]): string {
  return applyPresets(prompt, MARKETING_PRESETS, presetIds);
}

// Lip-sync has NO provider wired in this repo and Higgsfield stays off by
// policy (no paid spend). The panel states this honestly instead of faking
// a button; when Hossam links a subscription route, add it here as an entry.
export const LIP_SYNC_STATUS = 'no-provider' as const;
