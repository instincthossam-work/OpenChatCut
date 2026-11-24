// HyperFrames caption / text-emphasis pieces: marker-highlight (hand-drawn stroke
// over one word) and mk-callout-highlight (word-by-word sweep for voiceover sync).
import { PRELUDE, SCHEME_OPTIONS, accent, bool, color, exit, number, select, template, text } from './runtime.mjs';

const SANS = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';

export const EMPHASIS = [
  template({
    hf: 'marker-highlight', hfType: 'component', id: 'hf-marker-highlight', category: 'text-effects', seconds: 3.5,
    name: 'تمييز كلمة بقلم ماركر — Marker Highlight',
    desc: 'جملة تستقر ثم تُرسم ضربة قلم يدوية (تظليل، دائرة، خط سفلي أو شخبطة) فوق الكلمة المهمة في توقيت محدد مع نبضة خفيفة.',
    schema: [
      text('text', 'الجملة', 'Ship it with confidence'),
      text('emphasisWord', 'الكلمة المميزة', 'confidence'),
      select('style', 'نوع الضربة', 'highlight', [
        { label: 'تظليل', value: 'highlight' },
        { label: 'دائرة', value: 'circle' },
        { label: 'خط سفلي', value: 'underline' },
        { label: 'شخبطة', value: 'scribble' },
      ]),
      number('drawAt', 'توقيت الرسم (ث)', 0.9, 0, 30, 0.1),
      accent(),
      exit(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#0b0c0e'),
      color('textColor', 'لون النص', '#f8fafc'),
    ],
    code: String.raw`const HfMarkerHighlight = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'Ship it with confidence').trim().replace(/\s+/g, ' ');
  const word = str(p.emphasisWord, 'confidence').trim();
  const at = word ? textValue.toLowerCase().indexOf(word.toLowerCase()) : -1;
  const STYLES = {
    highlight: { vb: '0 0 100 40', box: { left: '-3%', top: '14%', width: '106%', height: '76%' }, z: 0, sw: 26, op: 0.5, d: 'M 3 24 C 22 20.5, 47 25.5, 68 22.5 C 79 21, 90 23, 97 21.5' },
    circle: { vb: '0 0 100 40', box: { left: '-13%', top: '-26%', width: '126%', height: '152%' }, z: 2, sw: 2.8, op: 1, d: 'M 22 7 C 58 1, 95 8, 97 20 C 99 31, 74 38, 44 37 C 16 36, 2 29, 3 19 C 4 10, 22 4, 52 4.5' },
    underline: { vb: '0 0 100 12', box: { left: '-2%', bottom: '-14%', width: '105%', height: '22%' }, z: 2, sw: 4.5, op: 1, d: 'M 2 7 C 20 4.5, 46 8.5, 66 6 C 80 4.5, 92 7.5, 98 5.5' },
    scribble: { vb: '0 0 100 40', box: { left: '-2%', top: '12%', width: '104%', height: '76%' }, z: 2, sw: 5, op: 0.65, d: 'M 6 13 C 34 9.5, 66 11, 94 9 C 60 15, 26 16, 7 20 C 36 18, 68 21, 93 18 C 62 25, 28 27, 8 29' },
  };
  const st = STYLES[pick(p.style, ['highlight', 'circle', 'underline', 'scribble'], 'highlight')];
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const OUT_BASE = exitMode === 'none' ? 0 : 0.45;
  const s = D < 0.55 + 0.6 + OUT_BASE ? D / (0.55 + 0.6 + OUT_BASE) : 1;
  const IN = 0.55 * s, DRAW = 0.6 * s, POP = 0.32 * s, OUT = OUT_BASE * s, OUT_START = D - OUT;
  const drawAt = Math.min(Math.max(0, num(p.drawAt, 0.9)), Math.max(0, OUT_START - (DRAW + POP)));
  const rise = tw(0, IN, EZ.p3o);
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const ink = tw(drawAt, DRAW, EZ.p2io);
  const pop = 1 + 0.045 * yoyo(drawAt + DRAW * 0.7, POP / 2, EZ.p1o);
  const rtl = isRtl(textValue);
  const chars = Math.max(1, Array.from(textValue).length);
  const fontSize = Math.min(clamp(185 / chars, 4.2, 9.5) * cw, 16 * ch);
  const A = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const fontFamily = '${SANS}';
  const em = at < 0 ? null : (
    <span style={{ position: 'relative', display: 'inline-block', whiteSpace: 'nowrap', transform: 'scale(' + pop + ')' }}>
      <svg viewBox={st.vb} preserveAspectRatio="none" style={{ position: 'absolute', overflow: 'visible', zIndex: st.z, pointerEvents: 'none', ...st.box, transform: rtl ? 'scaleX(-1)' : undefined }}>
        <path d={st.d} pathLength={1} fill="none" stroke={A} strokeWidth={st.sw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1" strokeDashoffset={1 - ink} opacity={t >= drawAt ? st.op : 0} />
      </svg>
      <span style={{ position: 'relative', zIndex: 1 }}>{textValue.slice(at, at + word.length)}</span>
    </span>
  );
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: p.showBg === false ? 'transparent' : hex(p.bgColor, '#0b0c0e'), color: hex(p.textColor, '#f8fafc'), display: 'grid', placeItems: 'center' }}>
      <div style={{ maxWidth: 86 * cw, textAlign: 'center', opacity: rise * (1 - out), transform: 'translateY(' + (mix(6 * ch, 0, rise) + (exitMode === 'up' ? -7 * ch * out : 0)) + 'px)' }}>
        <p style={{ margin: 0, fontSize, fontWeight: 600, lineHeight: rtl ? 1.5 : 1.14, letterSpacing: lsp(textValue, '-0.03em'), ...bidi(textValue) }}>
          {at < 0 ? textValue : textValue.slice(0, at)}{em}{at < 0 ? null : textValue.slice(at + word.length)}
        </p>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'mk-callout-highlight', hfType: 'block', id: 'hf-mk-callout-highlight', category: 'text-effects', seconds: 8,
    name: 'إضاءة الكلمات مع التعليق — Word-Sweep Highlight',
    desc: 'جملة تتحول كلماتها من الباهت إلى الواضح كلمة بعد كلمة على مدى زمني قابل للضبط لمزامنتها مع التعليق الصوتي.',
    schema: [
      text('text', 'الجملة', 'Functionality was our goal from the very beginning'),
      select('scheme', 'نظام الألوان', 'dark', SCHEME_OPTIONS),
      number('fontSize', 'حجم الخط', 60, 20, 160, 1),
      number('maxWidth', 'أقصى عرض للنص', 700, 200, 1800, 10),
      number('x', 'الموضع الأفقي (بكسل من الحافة)', 1030, 0, 1900, 10),
      bool('centered', 'توسيط أفقي', false),
      number('sweepStart', 'بداية الإضاءة (ث)', 1.2, 0, 60, 0.1),
      number('sweepEnd', 'نهاية الإضاءة (ث)', 6.2, 0.1, 60, 0.1),
    ],
    code: String.raw`const HfMkCalloutHighlight = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'Functionality was our goal from the very beginning');
  const words = textValue.trim().split(/\s+/).filter(Boolean);
  const N = Math.max(1, words.length);
  const dark = p.scheme !== 'light';
  const FULL = dark ? '#f5f5f7' : '#1d1d1f';
  const FAINT = dark ? 'rgba(245,245,247,0.32)' : '#bcbcc2';
  const s0 = Math.max(0, num(p.sweepStart, 1.2));
  const s1 = Math.max(s0 + 0.05, num(p.sweepEnd, 6.2));
  const k = tw(s0, s1 - s0) * N;
  const enter = tw(0.3, 0.7, EZ.p3o), leave = tw(D - 0.5, 0.4, EZ.p2i);
  const rtl = isRtl(textValue);
  const x = num(p.x, 1030);
  const centered = p.centered === true || p.centered === 'true';
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: centered ? 'center' : 'flex-start', visibility: t >= D - 0.02 ? 'hidden' : 'visible' }}>
      <div style={{ flex: 'none', marginLeft: centered ? 0 : x, maxWidth: num(p.maxWidth, 700), fontFamily, fontSize: num(p.fontSize, 60), lineHeight: rtl ? 1.6 : 1.3, fontWeight: 500, letterSpacing: lsp(textValue, '-0.015em'), textAlign: rtl ? 'right' : 'left', opacity: k01(mix(enter, 0, leave)), transform: 'translateY(' + mix(mix(24, 0, enter), -16, leave) + 'px)', ...bidi(textValue) }}>
        {words.map((w, i) => (
          <span key={i} style={{ color: interpolateColors(k01(k - i), [0, 1], [FAINT, FULL]) }}>{w}{i < words.length - 1 ? ' ' : ''}</span>
        ))}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
