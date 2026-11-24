// HyperFrames badges & counters: count-up, star-rating-fill, conic-progress-ring.
import { PRELUDE, accent, bool, color, exit, number, select, template, text } from './runtime.mjs';

const SANS = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';
const NUMERALS = select('numerals', 'شكل الأرقام', 'latin', [
  { label: 'لاتينية 123', value: 'latin' },
  { label: 'عربية ١٢٣', value: 'arabic' },
]);

export const COUNTERS = [
  template({
    hf: 'count-up', hfType: 'component', id: 'hf-count-up', category: 'infographics', seconds: 3,
    name: 'عدّاد إحصائي متصاعد — Count Up',
    desc: 'رقم إحصائي يتسارع من قيمة البداية إلى النهاية ثم يتباطأ ويستقر بنبضة تكبير هادئة، مع بادئة ولاحقة ثابتتين.',
    schema: [
      number('start', 'قيمة البداية', 0, -1000000000, 1000000000, 1),
      number('end', 'قيمة النهاية', 100, -1000000000, 1000000000, 1),
      text('prefix', 'بادئة', ''),
      text('suffix', 'لاحقة', '%'),
      accent(),
      bool('glow', 'توهج خفيف', false),
      exit(),
      NUMERALS,
    ],
    code: String.raw`const HfCountUp = ({ item }) => {
${PRELUDE}
  const start = num(p.start, 0), end = num(p.end, 100);
  const prefix = str(p.prefix, ''), suffix = str(p.suffix, '%');
  const A = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const glow = p.glow === true || p.glow === 'true';
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const fmt = (v) => {
    const s = Math.round(v).toLocaleString('en-US');
    return p.numerals === 'arabic' ? s.replace(/[0-9]/g, (d) => AR[Number(d)]).replace(/,/g, '٬') : s;
  };
  const OUT_BASE = exitMode === 'none' ? 0 : 0.45;
  const sc = D < 2.05 + OUT_BASE ? D / (2.05 + OUT_BASE) : 1;
  const IN = 2.05 * sc, OUT = OUT_BASE * sc, COUNT = 1.72 * sc, PH = 0.165 * sc, ARRIVAL = 0.38 * sc;
  const HOLD = Math.max(0, D - IN - OUT), OUT_START = IN + HOLD;
  const lastFrame = Math.max(1, Math.round(COUNT * 30));
  const row = Math.min(lastFrame, Math.max(0, Math.floor((t / COUNT) * lastFrame + 1e-6)));
  const value = fmt(start + (end - start) * EZ.sio(row / lastFrame));
  const chars = Math.max(Array.from(prefix + fmt(start) + suffix).length, Array.from(prefix + fmt(end) + suffix).length, 1);
  const fontSize = Math.min(Math.min(20, 150 / chars) * cw, 34 * ch);
  const arrive = tw(0, ARRIVAL, EZ.p2o), settle = tw(0, ARRIVAL, EZ.p3o);
  const pulse = mix(mix(0, 0.07, tw(COUNT, PH, EZ.p3o)), 0, tw(COUNT + PH, PH, EZ.p2o));
  const drift = -0.55 * ch * yoyo(IN, Math.max(0, HOLD - 0.25) / 2, EZ.sio);
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const y = mix(2.2 * ch, 0, settle) + drift + (exitMode === 'up' ? -2.2 * ch * out : 0);
  const scale = mix(0.98, 1, settle) + pulse - (exitMode === 'up' ? 0.015 * out : 0);
  const lift = (s) => (/^[$€£¥₹₩]$/.test(s) ? '-0.31em' : /^[+−±×=~<>-]+$/.test(s) ? '-0.36em' : 0);
  const affix = { position: 'relative', flex: '0 0 auto', color: hexMix(A, '#f8fafc', 0.72), fontSize: '0.55em', fontWeight: 600, letterSpacing: '-0.02em' };
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      <div style={{ display: 'flex', width: 92 * cw, alignItems: 'baseline', justifyContent: 'center', direction: dirOf(prefix + suffix), color: A, fontSize, fontVariantNumeric: 'tabular-nums', fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.045em', whiteSpace: 'nowrap', transformOrigin: '50% 58%', textShadow: glow ? '0 ' + 2.4 * ch + 'px ' + 7 * ch + 'px ' + alpha(A, 0.24) : 'none', opacity: arrive * (1 - out), transform: 'translateY(' + y + 'px) scale(' + scale + ')' }}>
        {prefix ? <span style={{ ...affix, top: lift(prefix), marginInlineEnd: '0.14em', letterSpacing: lsp(prefix, '-0.02em') }}>{prefix}</span> : null}
        <span style={{ display: 'inline-block', minWidth: '1ch', direction: 'ltr', unicodeBidi: 'isolate' }}>{value}</span>
        {suffix ? <span style={{ ...affix, top: lift(suffix), marginInlineStart: '0.14em', letterSpacing: lsp(suffix, '-0.02em') }}>{suffix}</span> : null}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'star-rating-fill', hfType: 'component', id: 'hf-star-rating-fill', category: 'infographics', seconds: 4,
    name: 'تقييم بالنجوم يمتلئ — Star Rating Fill',
    desc: 'صف نجوم تمتلئ طبقته الملونة حتى قيمة التقييم مع الحفاظ على النجمة الكسرية، ونبضة لكل نجمة، وعدّاد للقيمة بالتزامن.',
    schema: [
      number('rating', 'التقييم', 4.8, 0, 5, 0.1),
      number('starCount', 'عدد النجوم', 5, 1, 10, 1),
      select('showValue', 'إظهار الرقم', 'yes', [
        { label: 'نعم', value: 'yes' },
        { label: 'لا', value: 'no' },
      ]),
      color('fillColor', 'لون الامتلاء', '#71f5a7'),
      color('baseColor', 'لون النجوم الفارغة', '#94a3b8'),
      color('textColor', 'لون الرقم', '#f8fafc'),
      NUMERALS,
    ],
    code: String.raw`const HfStarRatingFill = ({ item }) => {
${PRELUDE}
  const count = Math.round(clamp(num(p.starCount, 5), 1, 10));
  const rating = Math.min(clamp(num(p.rating, 4.8), 0, 5), count);
  const fillPercent = (rating / count) * 100;
  const sc = D < 1.9 ? D / 1.9 : 1;
  const IN = 1.5 * sc, OUT = 0.4 * sc, OUT_START = IN + Math.max(0, D - IN - OUT);
  const FS = 0.2 * sc, FD = 1.1 * sc, POP = 0.2 * sc;
  const k = tw(FS, FD, EZ.p2o);
  const out = tw(OUT_START, OUT, EZ.p2i);
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const raw = (rating * k).toFixed(1);
  const valueText = p.numerals === 'arabic' ? raw.replace(/[0-9]/g, (d) => AR[Number(d)]).replace('.', '٫') : raw;
  const popScale = (i) => {
    if (i >= Math.ceil(rating)) return 1;
    const at = FS + FD * (i / Math.max(1, rating)) * 0.82;
    return mix(mix(1, 1.06, tw(at, POP * 0.45, EZ.p2o)), 1, tw(at + POP * 0.45, POP * 0.55, EZ.p2o));
  };
  const STAR = 'M50 0 61.8 36.2 100 36.2 69.1 58.6 80.9 95 50 72.4 19.1 95 30.9 58.6 0 36.2 38.2 36.2Z';
  const row = (fill) => Array.from({ length: count }, (_, i) => (
    <div key={i} style={{ flex: '1 1 0', minWidth: 0, aspectRatio: '1', transform: 'scale(' + popScale(i) + ')' }}>
      <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', overflow: 'visible', display: 'block' }}><path d={STAR} fill={fill} /></svg>
    </div>
  ));
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3 * cw, direction: 'ltr', opacity: 1 - out }}>
        <div style={{ position: 'relative', width: Math.min(68 * cw, 72 * ch * count) }}>
          <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>{row(alpha(hex(p.baseColor, '#94a3b8'), 0.68))}</div>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', clipPath: 'inset(0 ' + (100 - fillPercent * k) + '% 0 0)' }}>{row(hex(p.fillColor, '#71f5a7'))}</div>
        </div>
        {p.showValue === 'no' ? null : <div style={{ minWidth: '2.2em', fontSize: Math.min(9 * cw, 16 * ch), fontWeight: 720, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.04em', lineHeight: 1, textAlign: 'right', color: hex(p.textColor, '#f8fafc') }}>{valueText}</div>}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'conic-progress-ring', hfType: 'component', id: 'hf-conic-progress-ring', category: 'infographics', seconds: 4,
    name: 'حلقة تقدّم دائرية — Conic Progress Ring',
    desc: 'حلقة تقدّم تمتلئ زاويتها ويتزامن معها الرقم في المركز من نسبة مئوية واحدة، ثم تتلاشى بهدوء.',
    schema: [
      number('progress', 'نسبة التقدم %', 100, 0, 100, 1),
      number('thickness', 'سماكة الحلقة %', 12, 4, 30, 1),
      text('label', 'النص في المركز', '100'),
      color('ringColor', 'لون الامتلاء', '#35d6a0'),
      color('trackColor', 'لون المسار', '#1b2938'),
      color('textColor', 'لون الرقم', '#f4f7fb'),
    ],
    code: String.raw`const HfConicProgressRing = ({ item }) => {
${PRELUDE}
  const target = clamp(num(p.progress, 100), 0, 100);
  const thick = clamp(num(p.thickness, 12), 4, 30);
  const label = str(p.label, '100').trim();
  const sc = D < 1.9 ? D / 1.9 : 1;
  const IN = 1.4 * sc, OUT = 0.5 * sc, OUT_START = IN + Math.max(0, D - IN - OUT);
  const fill = target * tw(0, IN, EZ.p2o);
  const out = tw(OUT_START, OUT, EZ.p2i);
  const m = label.match(/^(-?\d+(?:\.\d+)?)(.*)$/);
  const shown = m ? Math.round(Number(m[1]) * (target > 0 ? fill / target : 1)) + m[2] : label;
  const ring = hex(p.ringColor, '#35d6a0'), track = hex(p.trackColor, '#1b2938');
  const mask = 'radial-gradient(farthest-side, transparent calc(100% - ' + thick + '%), #000 0)';
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center', color: hex(p.textColor, '#f4f7fb') }}>
      <div style={{ position: 'relative', width: Math.min(68 * cw, 68 * ch), aspectRatio: '1', opacity: 1 - out }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(from -90deg, ' + ring + ' 0 ' + fill + '%, ' + track + ' ' + fill + '% 100%)', WebkitMaskImage: mask, maskImage: mask }} />
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: Math.min(18 * cw, 18 * ch), fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: lsp(shown, '-0.04em'), lineHeight: 1, ...bidi(shown) }}>{shown}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
