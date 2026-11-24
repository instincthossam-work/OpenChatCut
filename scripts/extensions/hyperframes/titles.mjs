// HyperFrames title / kinetic-type components: headline-slam, per-word-rise,
// titlecard-lockup. Components have no fixed size upstream (they fill the host
// box with container queries); cqw/cqh become cw/ch = 1% of the 1920×1080 item.
import { PRELUDE, accent, bool, color, exit, number, select, template, text } from './runtime.mjs';

const SANS = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';

export const TITLES = [
  template({
    hf: 'headline-slam', hfType: 'component', id: 'hf-headline-slam', category: 'title-cards', seconds: 3.5,
    name: 'عنوان صادم بارتجاج — Headline Slam',
    desc: 'عنوان ضخم يهبط من حجم كبير إلى مكانه، يرتج ثلاث لقطات عند الهبوط، يطفو بخفة ثم يندفع للأعلى عند الخروج.',
    schema: [
      text('text', 'العنوان', 'Ship it today'),
      number('accentWord', 'رقم الكلمة الملونة (يبدأ من 0)', 1, -1, 20, 1),
      accent(),
      bool('shadow', 'ظل للنص', true),
      color('textColor', 'لون النص', '#f8fafc'),
    ],
    code: String.raw`const HfHeadlineSlam = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'Ship it today').trim();
  const words = textValue ? textValue.split(/\s+/) : [''];
  const accentIndex = Math.trunc(num(p.accentWord, 1));
  const accentColor = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const len = Math.max(1, Array.from(textValue).length);
  const fontSize = (len * 10.5 * 0.62 > 56 ? Math.max(3.5, 56 / (len * 0.62)) : 10.5) * cw;
  const sc = D < 1.18 ? D / 1.18 : 1;
  const IN = 0.72 * sc, OUT = 0.46 * sc, LAND = 0.58 * sc, SHAKE = sc / 30;
  const HOLD = Math.max(0, D - IN - OUT), OUT_START = IN + HOLD;
  const slam = tw(0, LAND, EZ.xo);
  const s1 = tw(LAND, SHAKE, EZ.p2o), s2 = tw(LAND + SHAKE, SHAKE, EZ.p2o), s3 = tw(LAND + 2 * SHAKE, SHAKE, EZ.p2o);
  const shakeX = mix(mix(mix(0, 0.55 * cw, s1), -0.38 * cw, s2), 0, s3);
  const shakeY = mix(mix(mix(0, -0.3 * ch, s1), 0.2 * ch, s2), 0, s3);
  const drift = -0.55 * ch * yoyo(IN, HOLD / 2, EZ.sio);
  const exitY = -120 * ch * tw(OUT_START, OUT, EZ.p4i);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', color: hex(p.textColor, '#f8fafc'), fontFamily, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', transform: 'translate(' + shakeX + 'px,' + shakeY + 'px)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2 * cw, width: 90 * cw, minHeight: 22 * ch, fontSize, fontWeight: 900, lineHeight: isRtl(textValue) ? 1.35 : 0.88, letterSpacing: lsp(textValue, -0.5 * cw), whiteSpace: 'nowrap', direction: dirOf(textValue), textShadow: p.shadow === false || p.shadow === 'false' ? 'none' : '0 ' + 1.2 * ch + 'px ' + 4.5 * ch + 'px rgba(0,0,0,0.52)', opacity: k01(slam), transform: 'translateY(' + (drift + exitY) + 'px) scale(' + mix(1.6, 1, slam) + ')' }}>
          {words.map((w, i) => <span key={i} style={{ color: i === accentIndex ? accentColor : undefined }}>{w}</span>)}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'per-word-rise', hfType: 'component', id: 'hf-per-word-rise', category: 'text-effects', seconds: 3.5,
    name: 'كلمات تصعد بتتابع — Per Word Rise',
    desc: 'تصعد الكلمات (أو الحروف اللاتينية) إلى مكانها بتتابع من الضبابية إلى الوضوح وتستقر بنعومة. مع النص العربي تتحرك الكلمات كاملة للحفاظ على اتصال الحروف.',
    schema: [
      text('text', 'النص', 'WORDS IN MOTION'),
      select('split', 'وحدة الحركة', 'word', [
        { label: 'كلمة', value: 'word' },
        { label: 'حرف (للنص اللاتيني)', value: 'char' },
      ]),
      text('cues', 'توقيتات الهبوط بالثواني (اختياري، مفصولة بفواصل)', ''),
      accent(),
      exit(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#0b0c0e'),
    ],
    code: String.raw`const HfPerWordRise = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'WORDS IN MOTION');
  const rtl = isRtl(textValue);
  const charMode = p.split === 'char' && !RTL_RE.test(textValue);
  let units = charMode ? Array.from(textValue) : textValue.trim().split(/\s+/).filter(Boolean);
  if (!units.length) units = [''];
  const n = units.length;
  const color = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const charCount = Math.max(1, Array.from(textValue).length);
  const fontSize = Math.min(Math.min(9.5, 126 / charCount) * cw, 15 * ch);
  const OUT_BASE = exitMode === 'none' ? 0 : 0.5;
  const s = D < 1.45 + OUT_BASE ? D / (1.45 + OUT_BASE) : 1;
  const RISE = 0.74 * s, STAGGER = n > 1 ? 0.62 * s : 0, EXIT_STAGGER = n > 1 ? 0.14 * s : 0;
  const IN = 1.45 * s, OUT = OUT_BASE * s, EXIT_MOVE = Math.max(0.001, OUT - EXIT_STAGGER);
  const cues = str(p.cues, '').split(',').map((v) => v.trim()).filter(Boolean).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
  let landings, riseEnd;
  if (cues.length) {
    const gap = cues.length >= 2 ? Math.max(0.05, (cues[cues.length - 1] - cues[0]) / (cues.length - 1)) : RISE * 0.4;
    const last = cues[cues.length - 1];
    landings = units.map((_, i) => clamp(i < cues.length ? cues[i] : last + (i - (cues.length - 1)) * gap, 0.05, Math.max(RISE * 0.5, D - OUT)));
    riseEnd = Math.min(D - OUT, Math.max(IN, Math.max.apply(null, landings)));
  } else {
    const step = n > 1 ? STAGGER / (n - 1) : 0;
    landings = units.map((_, i) => i * step + RISE);
    riseEnd = IN;
  }
  const OUT_START = riseEnd + Math.max(0, D - riseEnd - OUT);
  const R = 0.07, SEAM = ((1 - R) / 0.78) * 0.5, b = SEAM * 0.22, c = 3 * R - 2 * b, d = b - 2 * R;
  const landEase = (q) => {
    if (q <= 0) return 0;
    if (q >= 1) return 1;
    if (q < 0.78) { const x = q / 0.78; return (1 - R) * (0.5 * (1 - Math.pow(1 - x, 3)) + 0.5 * x); }
    const u = (q - 0.78) / 0.22;
    return 1 - R + b * u + c * u * u + d * u * u * u;
  };
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: p.showBg === false ? 'transparent' : hex(p.bgColor, '#0b0c0e'), display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'center', width: 88 * cw, columnGap: charMode ? '0.045em' : 1.8 * cw, rowGap: 2.8 * ch, fontSize, fontWeight: 780, lineHeight: rtl ? 1.4 : 1.08, letterSpacing: charMode || rtl ? 0 : '-0.035em', textAlign: 'center', color, direction: rtl ? 'rtl' : 'ltr' }}>
        {units.map((u, i) => {
          const startAt = Math.max(0, landings[i] - RISE);
          const k = landEase(k01((t - startAt) / Math.max(0.08, landings[i] - startAt)));
          const ex = n > 1 ? (i * EXIT_STAGGER) / (n - 1) : 0;
          const o = exitMode === 'none' ? 0 : tw(OUT_START + ex, EXIT_MOVE, EZ.p2i);
          const y = mix(8 * ch, 0, k) + (exitMode === 'up' ? -4.5 * ch * o : 0);
          const blur = mix(1.4 * ch, 0, k) + (exitMode === 'up' ? 0.7 * ch * o : 0);
          const space = charMode && /\s/.test(u);
          return <span key={i} style={{ display: 'inline-block', width: space ? '0.36em' : undefined, opacity: k01(k) * (1 - o), transform: 'translateY(' + y + 'px)', filter: 'blur(' + blur + 'px)' }}>{space ? '\u00a0' : u}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'titlecard-lockup', hfType: 'component', id: 'hf-titlecard-lockup', category: 'title-cards', seconds: 4,
    name: 'بطاقة عنوان هادئة — Titlecard Lockup',
    desc: 'بطاقة عنوان رصينة: كلمة تمهيدية تظهر صاعدة، اسم رئيسي يستقر في المنتصف، خط رفيع يُرسم، ثم وصف صغير تحته وثبات تام.',
    schema: [
      text('wordmark', 'العنوان الرئيسي', 'HYPERFRAMES'),
      text('label', 'الوصف السفلي', 'WRITE HTML. RENDER VIDEO.'),
      text('kicker', 'الكلمة التمهيدية', 'INTRODUCING'),
      select('rule', 'الخط الفاصل', 'show', [
        { label: 'إظهار', value: 'show' },
        { label: 'إخفاء', value: 'hide' },
      ]),
      accent(),
      exit(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#0b0c0e'),
      color('fgColor', 'لون النص', '#f8fafc'),
    ],
    code: String.raw`const HfTitlecardLockup = ({ item }) => {
${PRELUDE}
  const clean = (v, d) => str(v, d).trim().replace(/\s+/g, ' ');
  const wordmark = clean(p.wordmark, 'HYPERFRAMES');
  const label = clean(p.label, 'WRITE HTML. RENDER VIDEO.');
  const kicker = clean(p.kicker, 'INTRODUCING');
  const fg = hex(p.fgColor, '#f8fafc'), bg = hex(p.bgColor, '#0b0c0e');
  const ink = hexMix(fg, bg, 0.62);
  const ruleColor = hexMix(HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')], fg, 0.6);
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const OUT_BASE = exitMode === 'none' ? 0 : 0.5;
  const ps = D < 1.8 + OUT_BASE ? D / (1.8 + OUT_BASE) : 1;
  const IN = 1.8 * ps, OUT = OUT_BASE * ps, OUT_START = IN + Math.max(0, D - IN - OUT);
  const kIn = tw(0, 0.45 * ps, EZ.p2o), wIn = tw(0.25 * ps, 0.85 * ps, EZ.p3o);
  const rIn = tw(0.9 * ps, 0.55 * ps, EZ.p2o), lIn = tw(1.3 * ps, 0.5 * ps, EZ.p2o);
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const chars = Math.max(1, Array.from(wordmark).length);
  const size = Math.min(Math.min(12, 84 / (chars * 0.78)) * cw, 22 * ch);
  const fontFamily = '${SANS}';
  const monoFontFamily = 'Space Mono, Cairo, ui-monospace, monospace, Segoe UI, Arial';
  const mono = (s, size, spacing) => ({ color: ink, fontFamily: monoFontFamily, fontSize: size, fontWeight: 600, letterSpacing: lsp(s, spacing), textIndent: lsp(s, spacing), textTransform: caps(s), ...bidi(s) });
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: p.showBg === false ? 'transparent' : bg, display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: 92 * cw, textAlign: 'center', opacity: 1 - out, transform: 'translateY(' + (exitMode === 'up' ? -2.4 * ch * out : 0) + 'px)' }}>
        {kicker ? <div style={{ ...mono(kicker, 2.6 * cm, '0.3em'), marginBottom: 3.4 * ch, lineHeight: 1.2, opacity: kIn, transform: 'translateY(' + mix(2.2 * ch, 0, kIn) + 'px)' }}>{kicker}</div> : null}
        <div style={{ color: fg, fontSize: size, fontWeight: 600, lineHeight: isRtl(wordmark) ? 1.4 : 1, letterSpacing: lsp(wordmark, '-0.03em'), whiteSpace: 'nowrap', opacity: wIn, transform: 'scale(' + mix(0.96, 1, wIn) + ')', ...bidi(wordmark) }}>{wordmark}</div>
        {p.rule === 'hide' ? null : <div style={{ width: 34 * cw, height: Math.max(1, 0.2 * cm), marginTop: 4 * ch, background: ruleColor, opacity: 0.62, transformOrigin: isRtl(wordmark) ? '100% 50%' : '0% 50%', transform: 'scaleX(' + rIn + ')' }} />}
        {label ? <div style={{ ...mono(label, 2.2 * cm, '0.34em'), marginTop: 3.2 * ch, lineHeight: 1.4, opacity: lIn, transform: 'translateY(' + mix(1.8 * ch, 0, lIn) + 'px)' }}>{label}</div> : null}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
