// HyperFrames data & comparison pieces: bar-chart-race (ranked bars overtaking
// each other), before-after-wipe and comparison-split (a divider wipes the
// "after" panel over the "before" one). Every side-anchored layout mirrors for
// RTL: names/bars/axis in the race, wipe origin, chips and window art in the wipes.
import { AR_PRELUDE, AR_SANS, PRELUDE, ACCENT_OPTIONS, SCHEME_OPTIONS, exit, color, number, numerals, select, side, template, text } from './runtime.mjs';

const SERIES = [
  'القاهرة: 42, 58, 71, 96, 118, 131',
  'الإسكندرية: 30, 46, 68, 92, 126, 168',
  'الجيزة: 55, 62, 66, 70, 74, 79',
  'المنصورة: 18, 33, 52, 61, 88, 104',
  'أسيوط: 25, 28, 44, 58, 63, 72',
  'طنطا: 12, 20, 39, 47, 55, 90',
  'الأقصر: 8, 11, 15, 24, 40, 66',
  'أسوان: 35, 37, 38, 40, 42, 44',
].join('; ');

const wipeSide = () => select('side', 'جهة ظهور «بعد»', 'auto', [
  { label: 'تلقائي حسب اتجاه النص', value: 'auto' },
  { label: 'من الشمال', value: 'left' },
  { label: 'من اليمين', value: 'right' },
]);

// Dark / light token sets (upstream fallbacks / upstream demo theme).
const THEME_CODE = String.raw`
  const light = p.scheme === 'light';
  const T = light
    ? { bg: '#f4f6f9', fg: '#14161b', surface: '#ffffff', border: '#dfe4ec', muted: '#94a3b8', brand: '#1d4ed8' }
    : { bg: '#07111f', fg: '#f8fafc', surface: '#172033', border: '#334155', muted: '#94a3b8', brand: '#22c55e' };
  const chip = (s) => ({ position: 'absolute', zIndex: 4, top: 4 * ch, padding: 1.2 * ch + 'px ' + 2.2 * cw + 'px', borderRadius: 999, fontSize: Math.min(3 * cw, 4.2 * ch), lineHeight: isRtl(s) ? 1.35 : 1, letterSpacing: lsp(s, '0.08em'), textTransform: caps(s), whiteSpace: 'nowrap', ...bidi(s) });
`;

export const COMPARE_DATA = [
  template({
    hf: 'bar-chart-race', hfType: 'block', id: 'hf-bar-chart-race', category: 'data-visualization', seconds: 12,
    name: 'سباق الأعمدة — Bar Chart Race',
    desc: 'رسم أعمدة أفقية مرتبة بتكبر وتسبق بعض سنة ورا سنة، والمحور بيتظبط لوحده والأول بيتلوّن بلون مميز. الأسماء والأعمدة بتتعكس للعربي.',
    schema: [
      text('title', 'العنوان', 'المشتركين حسب المدينة'),
      text('subtitle', 'العنوان الفرعي', 'مرتبين حسب عدد المشتركين'),
      text('periodCaption', 'كلمة فوق السنة', 'السنة'),
      text('periods', 'الفترات (مفصولة بفاصلة)', '2019, 2020, 2021, 2022, 2023, 2024'),
      text('series', 'البيانات (الاسم: قيم بفاصلة؛ وبين كل سلسلة ;)', SERIES),
      number('barCount', 'عدد الأعمدة الظاهرة', 6, 3, 12, 1),
      number('periodDuration', 'مدة كل فترة (ثانية)', 2, 0.4, 6, 0.1),
      text('valuePrefix', 'قبل الرقم', ''),
      text('valueSuffix', 'بعد الرقم', ' ألف'),
      number('valueDecimals', 'عدد الكسور العشرية', 0, 0, 3, 1),
      text('footer', 'ملاحظة أسفل الرسم', 'بيانات توضيحية'),
      color('accent', 'لون الأول', '#c8452d'),
      side(),
      numerals(),
    ],
    code: String.raw`const HfBarChartRace = ({ item }) => {
${PRELUDE}${AR_PRELUDE}
  const title = str(p.title, 'المشتركين حسب المدينة'), subtitle = str(p.subtitle, 'مرتبين حسب عدد المشتركين');
  const caption = str(p.periodCaption, 'السنة'), footer = str(p.footer, 'بيانات توضيحية');
  let PERIODS = latinDigits(str(p.periods, '2019, 2020, 2021, 2022, 2023, 2024')).split(/[,،]/).map((s) => s.trim()).filter(Boolean);
  if (!PERIODS.length) PERIODS = ['1'];
  const NP = PERIODS.length;
  const SERIES = latinDigits(str(p.series, '')).split(/[\n;]/).map((line) => {
    const at = line.indexOf(':');
    if (at < 0) return null;
    const vals = line.slice(at + 1).split(/[,،]/).map((v) => Number(v.trim())).filter((v) => v === v && Number.isFinite(v));
    if (!vals.length || !line.slice(0, at).trim()) return null;
    return { name: line.slice(0, at).trim(), values: Array.from({ length: NP }, (_, i) => vals[Math.min(i, vals.length - 1)]) };
  }).filter(Boolean).slice(0, 24);
  const N = SERIES.length;
  const BARS = Math.round(clamp(num(p.barCount, 6), 1, 24));
  const PD = clamp(num(p.periodDuration, 2), 0.1, 30);
  const DEC = Math.round(clamp(num(p.valueDecimals, 0), 0, 6));
  const prefix = str(p.valuePrefix, ''), suffix = str(p.valueSuffix, ' ألف');
  const ACC = hex(p.accent, '#c8452d');
  const R = sideRight(p.side, title + (SERIES[0] ? SERIES[0].name : ''));
  const PITCH = 760 / BARS, BAR_H = Math.max(12, PITCH * 0.62), K = 10, KF = PD / K, KN = NP > 1 ? (NP - 1) * K + 1 : 1;
  const valueAt = (tt, s) => {
    if (NP < 2) return s.values[0];
    const u = tt / PD, i = clamp(Math.floor(u), 0, NP - 2), f = clamp(u - i, 0, 1);
    return s.values[i] + (s.values[i + 1] - s.values[i]) * f;
  };
  const ranksAt = (m) => {
    const order = SERIES.map((s, j) => ({ j, v: valueAt(m * KF, s) })).sort((a, b) => b.v - a.v || a.j - b.j);
    const row = []; order.forEach((o, r) => { row[o.j] = r; }); return row;
  };
  const mk = t / KF, m0 = clamp(Math.floor(mk), 0, Math.max(0, KN - 2));
  const ra = ranksAt(m0), rb = KN < 2 ? ra : ranksAt(m0 + 1), e = KN < 2 ? 0 : EZ.none(clamp(mk - m0, 0, 1));
  const ease = e * e * (3 - 2 * e);
  const fmt = (v) => digits(prefix + v.toLocaleString('en-US', { minimumFractionDigits: DEC, maximumFractionDigits: DEC }) + suffix);
  const values = SERIES.map((s) => valueAt(t, s));
  const byValue = values.map((v, j) => j).sort((a, b) => values[b] - values[a] || a - b);
  const leader = N ? byValue[0] : -1;
  const scaleMax = Math.max(N ? values[leader] * 1.06 : 1, 1e-6);
  const ex = Math.pow(10, Math.floor(Math.log10(scaleMax / 4))), fr = scaleMax / 4 / ex;
  const stepV = ex * (fr <= 1 ? 1 : fr <= 2 ? 2 : fr <= 5 ? 5 : 10);
  const X = (x) => (R ? 1920 - x : x);
  const period = digits(PERIODS[clamp(Math.floor(t / PD), 0, NP - 1)]);
  const S = Math.min(W / 1920, H / 1080);
  const ink = '#1f1d1b', dim = '#6b6560', paper = '#f5f3ef';
  const A = R ? 'right' : 'left';
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden', background: paper }}>
      <div data-hf-side={A} style={{ position: 'absolute', width: 1920, height: 1080, left: (W - 1920 * S) / 2, top: (H - 1080 * S) / 2, transform: 'scale(' + S + ')', transformOrigin: '0 0', overflow: 'hidden', fontFamily, color: ink }}>
        <div style={{ position: 'absolute', top: 58, left: 96, width: 1728, display: 'flex', flexDirection: R ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ textAlign: A }}>
            <div style={{ fontSize: 46, fontWeight: 700, lineHeight: isRtl(title) ? 1.4 : 1.1, letterSpacing: lsp(title, '-0.015em'), ...bidi(title) }}>{title}</div>
            <div style={{ marginTop: 10, fontSize: 19, color: dim, ...bidi(subtitle) }}>{subtitle}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: R ? 'flex-start' : 'flex-end' }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: dim, letterSpacing: lsp(caption, '0.18em'), textTransform: caps(caption), ...bidi(caption) }}>{caption}</div>
            <div style={{ marginTop: 4, fontSize: 72, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums', letterSpacing: lsp(period, '-0.02em'), direction: 'ltr', unicodeBidi: 'isolate' }}>{period}</div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, top: 236, width: 1920, height: 760, overflow: 'hidden' }}>
          {SERIES.map((s, j) => {
            const rank = ra[j] + (rb[j] - ra[j]) * ease;
            const bw = (values[j] / scaleMax) * 1180;
            const z = byValue.indexOf(j);
            const label = fmt(values[j]);
            return (
              <div key={j} style={{ position: 'absolute', top: 0, left: 0, width: 1920, height: PITCH, zIndex: 1000 - z, opacity: clamp(BARS - rank, 0, 1), transform: 'translateY(' + rank * PITCH + 'px)' }}>
                <div style={{ position: 'absolute', [A]: 96, width: 272, top: '50%', transform: 'translateY(-50%)', fontSize: 26, fontWeight: 600, lineHeight: 1.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', background: paper, ...bidi(s.name), textAlign: R ? 'left' : 'right' }}>{s.name}</div>
                <div style={{ position: 'absolute', [A]: 400, top: '50%', height: BAR_H, width: Math.max(0, bw), marginTop: -BAR_H / 2, borderRadius: 3, background: j === leader ? ACC : ink }} />
                <div style={{ position: 'absolute', [A]: 404, top: '50%', transform: 'translate(' + (R ? -bw : bw) + 'px, -50%)', padding: '0 12px', fontSize: 26, fontWeight: 600, lineHeight: 1.7, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', background: paper, ...bidi(label) }}>{label}</div>
              </div>
            );
          })}
        </div>
        <div style={{ position: 'absolute', inset: 0, zIndex: 5000 }}>
          {Array.from({ length: 12 }, (_, i) => {
            const tv = i * stepV, on = tv <= scaleMax, tx = X(400 + (tv / scaleMax) * 1180), tick = fmt(tv);
            return (
              <div key={i} style={{ opacity: on ? 1 : 0 }}>
                <div style={{ position: 'absolute', left: 0, top: 232, width: 1, height: 768, background: i === 0 ? 'rgba(31,29,27,0.5)' : 'rgba(31,29,27,0.11)', transform: 'translateX(' + tx + 'px)' }} />
                <div style={{ position: 'absolute', left: 0, top: 198, fontSize: 17, fontWeight: 500, color: dim, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', transform: 'translateX(' + tx + 'px) translateX(-50%)', ...bidi(tick) }}>{on ? tick : ''}</div>
              </div>
            );
          })}
        </div>
        <div style={{ position: 'absolute', [A]: 96, top: 1014, fontSize: 16, color: dim, ...bidi(footer) }}>{footer}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'before-after-wipe', hfType: 'component', id: 'hf-before-after-wipe', category: 'infographics', seconds: 4,
    name: 'مسح قبل وبعد — Before / After Wipe',
    desc: 'لوحتين فوق بعض: «بعد» بتتمسح فوق «قبل» بخط فاصل ومقبض دائري لحد نسبة التوقف، مع شارات للوحتين. في العربي المسح بيبدأ من اليمين.',
    schema: [
      text('labelA', 'شارة «قبل»', 'قبل'),
      text('labelB', 'شارة «بعد»', 'بعد'),
      number('restSplit', 'نسبة التوقف %', 50, 0, 100, 1),
      number('wipeAt', 'بداية المسح (ثانية)', 0.25, 0, 8, 0.05),
      select('accent', 'لون التمييز', 'green', ACCENT_OPTIONS),
      select('scheme', 'نظام الألوان', 'dark', SCHEME_OPTIONS),
      wipeSide(),
      exit(),
    ],
    code: String.raw`const HfBeforeAfterWipe = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${THEME_CODE}
  const la = str(p.labelA, 'قبل').trim(), lb = str(p.labelB, 'بعد').trim();
  const R = sideRight(p.side, la + lb);
  const acc = { green: T.brand, blue: '#38bdf8', violet: '#c5a3ff' }[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const wipeAt = clamp(num(p.wipeAt, 0.25), 0, 8), rest = clamp(num(p.restSplit, 50), 0, 100);
  const IN0 = wipeAt + 1.05, OUT0 = exitMode === 'none' ? 0 : 0.5;
  const sc = D < IN0 + OUT0 ? D / (IN0 + OUT0) : 1;
  const OUT = OUT0 * sc, OUT_START = IN0 * sc + Math.max(0, D - (IN0 + OUT0) * sc);
  const stageIn = tw(0, Math.min(0.32 * sc, IN0 * sc), EZ.p2o);
  const split = rest * tw(wipeAt * sc, 1.05 * sc, EZ.sio);
  const div = tw(wipeAt * sc, Math.min(0.22 * sc, 1.05 * sc), EZ.p1o);
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const A = R ? 'right' : 'left', B = R ? 'left' : 'right';
  const fill = (after) => ({ position: 'absolute', inset: 0, background: after ? 'linear-gradient(135deg, ' + mixHex(T.brand, T.surface, 0.32) + ' 0%, ' + T.surface + ' 58%, ' + mixHex(acc, T.surface, 0.22) + ' 100%)' : T.surface, backgroundImage: after ? undefined : 'linear-gradient(' + alpha(T.border, 0.34) + ' ' + 0.12 * cw + 'px, transparent ' + 0.12 * cw + 'px), linear-gradient(90deg, ' + alpha(T.border, 0.34) + ' ' + 0.12 * cw + 'px, transparent ' + 0.12 * cw + 'px)', backgroundSize: after ? undefined : 5 * cw + 'px ' + 5 * cw + 'px', display: 'grid', placeItems: 'center' });
  const mock = (after) => (
    <div style={{ width: 56 * cw, height: 56 * ch, boxSizing: 'border-box', padding: 4 * ch + 'px ' + 4 * cw + 'px', border: 0.16 * cw + 'px solid ' + (after ? mixHex(acc, T.border, 0.52) : T.border), borderRadius: 2.4 * cm, background: after ? mixHex(T.surface, T.brand, 0.86) : mixHex(T.surface, T.bg, 0.88), boxShadow: '0 ' + 2 * ch + 'px ' + 5 * cw + 'px ' + alpha(T.bg, 0.45) }}>
      <div style={{ width: '34%', height: 4.4 * ch, marginBottom: 4 * ch, borderRadius: 1.2 * ch, background: after ? acc : T.muted, opacity: after ? 0.92 : 0.5 }} />
      {[92, 68, 44].map((w) => <div key={w} style={{ width: w + '%', height: 2.4 * ch, marginBottom: 2.6 * ch, borderRadius: 1.2 * ch, background: after ? mixHex(T.brand, T.fg, 0.7) : T.muted, opacity: after ? 0.75 : 0.4 }} />)}
    </div>
  );
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: T.bg, color: T.fg, overflow: 'hidden' }}>
      <div data-hf-side={A} style={{ position: 'absolute', inset: 0, direction: R ? 'rtl' : 'ltr', opacity: stageIn * (1 - out), transform: 'translateY(' + (exitMode === 'up' ? -6 * ch * out : 0) + 'px)' }}>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          <div style={fill(false)}>{mock(false)}</div>
          {la ? <div style={{ ...chip(la), [B]: 4 * cw, border: 0.14 * cw + 'px solid ' + T.border, background: mixHex(T.surface, T.bg, 0.88), color: T.muted, fontWeight: 600 }}>{la}</div> : null}
        </div>
        <div style={{ position: 'absolute', inset: 0, zIndex: 2, overflow: 'hidden', clipPath: R ? 'inset(0 0 0 ' + (100 - split) + '%)' : 'inset(0 ' + (100 - split) + '% 0 0)' }}>
          <div style={fill(true)}>{mock(true)}</div>
          {lb ? <div style={{ ...chip(lb), [A]: 4 * cw, border: 0.14 * cw + 'px solid ' + mixHex(acc, T.border, 0.62), background: mixHex(T.surface, T.bg, 0.88), color: T.fg, fontWeight: 600 }}>{lb}</div> : null}
        </div>
        <div style={{ position: 'absolute', zIndex: 5, top: 0, bottom: 0, [A]: split + '%', width: 0.4 * cw, background: T.fg, transform: 'translateX(' + (R ? 50 : -50) + '%)', opacity: div, visibility: div > 0 ? 'visible' : 'hidden' }}>
          <div style={{ position: 'absolute', top: '50%', left: '50%', width: Math.min(5 * cw, 7 * ch), height: Math.min(5 * cw, 7 * ch), transform: 'translate(-50%, -50%)', boxSizing: 'border-box', borderRadius: '50%', border: 0.3 * cw + 'px solid ' + acc, background: T.fg }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'comparison-split', hfType: 'component', id: 'hf-comparison-split', category: 'infographics', seconds: 4,
    name: 'مقارنة بشاشة مقسومة — Comparison Split',
    desc: 'مقارنة بين شاشتين: نسخة باهتة «قبل» ونسخة مضيئة «بعد» بتتكشف بخط فاصل أفقي أو رأسي، وبعدين تختفي. الجهات بتتعكس للعربي.',
    schema: [
      text('labelA', 'شارة الجهة الأولى', 'الطريقة القديمة'),
      text('labelB', 'شارة الجهة التانية', 'مع الذكاء الاصطناعي'),
      number('split', 'نسبة التقسيم %', 50, 0, 100, 1),
      select('orientation', 'اتجاه التقسيم', 'horizontal', [
        { label: 'أفقي (جنب بعض)', value: 'horizontal' },
        { label: 'رأسي (فوق وتحت)', value: 'vertical' },
      ]),
      wipeSide(),
      color('accentColor', 'لون النقاط', '#f8fafc'),
    ],
    code: String.raw`const HfComparisonSplit = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${THEME_CODE}
  const la = str(p.labelA, 'الطريقة القديمة').trim(), lb = str(p.labelB, 'مع الذكاء الاصطناعي').trim();
  const R = sideRight(p.side, la + lb);
  const V = p.orientation === 'vertical';
  const acc = hex(p.accentColor, '#f8fafc');
  const target = clamp(num(p.split, 50), 0, 100);
  const sc = D < 1.9 ? D / 1.9 : 1;
  const OUT = 0.5 * sc, OUT_START = 1.4 * sc + Math.max(0, D - 1.9 * sc);
  const split = target * tw(0.25 * sc, 1.05 * sc, EZ.sio);
  const op = tw(0, 0.32 * sc, EZ.p2o) * (1 - tw(OUT_START, OUT, EZ.p2o));
  const A = R ? 'right' : 'left', B = R ? 'left' : 'right';
  const glow = alpha(T.fg, 0.45);
  const clip = V ? 'inset(0 0 ' + (100 - split) + '% 0)' : R ? 'inset(0 0 0 ' + (100 - split) + '%)' : 'inset(0 ' + (100 - split) + '% 0 0)';
  const win = (after) => (
    <div style={{ position: 'absolute', [A]: 14 * cw, top: 18 * ch, width: 72 * cw, height: 64 * ch, overflow: 'hidden', borderRadius: Math.min(3 * cw, 5 * ch), border: 0.16 * cw + 'px solid ' + (after ? glow : T.border), background: after ? mixHex(T.fg, T.surface, 0.08) : mixHex(T.surface, T.muted, 0.9), boxShadow: '0 ' + 2.2 * ch + 'px ' + (after ? 7 : 6) * cw + 'px ' + (after ? 'rgba(0,0,0,0.18)' : alpha(T.bg, 0.5)) }}>
      <div style={{ height: 12 * ch, display: 'flex', alignItems: 'center', gap: 1.2 * cw, padding: '0 ' + 2.4 * cw + 'px', borderBottom: 0.14 * cw + 'px solid ' + T.border }}>
        {[0, 1, 2].map((d) => <div key={d} style={{ width: Math.min(2.2 * cw, 3.2 * ch), height: Math.min(2.2 * cw, 3.2 * ch), borderRadius: '50%', background: after ? acc : T.muted, opacity: after ? 1 : 0.55 }} />)}
      </div>
      <div style={{ position: 'relative', height: 52 * ch }}>
        <div style={{ position: 'absolute', [A]: 7 * cw, top: 9 * ch, width: 31 * cw }}>
          {[94, 72, 48].map((w) => <div key={w} style={{ width: w + '%', height: 2.3 * ch, marginBottom: 2.4 * ch, borderRadius: 2 * ch, background: after ? alpha(T.fg, 0.72) : T.muted, opacity: after ? 1 : 0.48 }} />)}
        </div>
        <div style={{ position: 'absolute', [B]: 7 * cw, top: 7 * ch, width: Math.min(22 * cw, 32 * ch), height: Math.min(22 * cw, 32 * ch), boxSizing: 'border-box', borderRadius: R ? '64% 36% 42% 58%' : '36% 64% 58% 42%', border: 0.3 * cw + 'px solid ' + (after ? glow : T.border), background: after ? alpha(T.fg, 0.72) : T.muted, boxShadow: after ? '0 0 ' + 5 * cw + 'px rgba(0,0,0,0.18)' : 'none', opacity: after ? 1 : 0.5 }} />
      </div>
    </div>
  );
  const grid = 'linear-gradient(' + alpha(T.border, 0.38) + ' ' + 0.12 * cw + 'px, transparent ' + 0.12 * cw + 'px), linear-gradient(90deg, ' + alpha(T.border, 0.38) + ' ' + 0.12 * cw + 'px, transparent ' + 0.12 * cw + 'px)';
  const knob = Math.min(5 * cw, 7 * ch);
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: T.bg, color: T.fg, overflow: 'hidden' }}>
      <div data-hf-side={A} style={{ position: 'absolute', inset: 0, direction: R ? 'rtl' : 'ltr', opacity: op }}>
        <div style={{ position: 'absolute', inset: 0, background: T.surface, backgroundImage: grid, backgroundSize: 5 * cw + 'px ' + 5 * cw + 'px' }}>{win(false)}</div>
        <div style={{ position: 'absolute', inset: 0, zIndex: 2, background: mixHex(T.fg, T.surface, 0.18), clipPath: clip }}>{win(true)}</div>
        {la ? <div style={{ ...chip(la), ...(V ? { top: 'auto', bottom: 4 * ch } : {}), [B]: 4 * cw, border: 0.14 * cw + 'px solid ' + T.border, background: T.surface, color: T.muted, fontWeight: 700 }}>{la}</div> : null}
        {lb ? <div style={{ ...chip(lb), [A]: 4 * cw, border: 0.14 * cw + 'px solid ' + glow, background: mixHex(T.fg, T.surface, 0.08), color: T.fg, fontWeight: 700 }}>{lb}</div> : null}
        <div style={{ position: 'absolute', zIndex: 5, background: T.fg, boxShadow: '0 0 ' + 1.4 * cw + 'px ' + glow + ', 0 0 ' + 3 * cw + 'px rgba(0,0,0,0.45)', ...(V ? { left: 0, right: 0, top: split + '%', height: 0.45 * ch, transform: 'translateY(-50%)' } : { top: 0, bottom: 0, [A]: split + '%', width: 0.45 * cw, transform: 'translateX(' + (R ? 50 : -50) + '%)' }) }}>
          <div style={{ position: 'absolute', top: '50%', left: '50%', width: knob, height: knob, transform: 'translate(-50%, -50%)', boxSizing: 'border-box', borderRadius: '50%', border: 0.3 * cw + 'px solid ' + T.bg, background: T.fg, boxShadow: '0 0 ' + 2.2 * cw + 'px ' + glow }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
