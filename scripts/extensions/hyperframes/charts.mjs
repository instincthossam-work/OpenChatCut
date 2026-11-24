// HyperFrames minimal data pieces: mk-line-graph (one or two drawn series) and
// mk-progress-stat (big count-up numeral with a filling track). Upstream ships a
// light scheme only for the graph; a dark token set is added so the default reads
// on dark footage, and the light upstream look stays one select away.
import { PRELUDE, SCHEME_OPTIONS, bool, color, number, select, template, text } from './runtime.mjs';

const SANS = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';

export const CHARTS = [
  template({
    hf: 'mk-line-graph', hfType: 'block', id: 'hf-mk-line-graph', category: 'data-visualization', seconds: 7,
    name: 'رسم بياني خطي بسيط — Minimal Line Graph',
    desc: 'سلسلة أو سلسلتان تُرسمان على المحور مع نقاط تقفز وقيم تركب مقدمة الخط، وتسميات للمحور الأفقي ومفتاح ألوان.',
    schema: [
      text('label1', 'اسم السلسلة الأولى', 'Renders'),
      text('values1', 'قيم السلسلة الأولى (مفصولة بفواصل)', '12,26,22,38,44,58'),
      text('label2', 'اسم السلسلة الثانية', 'Projects'),
      text('values2', 'قيم السلسلة الثانية (اتركها فارغة لإخفائها)', '8,14,18,16,28,36'),
      text('xLabels', 'تسميات المحور الأفقي', 'Jan,Feb,Mar,Apr,May,Jun'),
      color('color1', 'لون السلسلة الأولى', '#0071e3'),
      color('color2', 'لون السلسلة الثانية', '#45d6c8'),
      select('scheme', 'نظام الألوان', 'dark', SCHEME_OPTIONS),
      bool('showValues', 'إظهار القيم', true),
    ],
    code: String.raw`const HfMkLineGraph = ({ item }) => {
${PRELUDE}
  const dark = p.scheme !== 'light';
  const ink = dark ? '#f5f5f7' : '#1d1d1f', dim = dark ? '#a1a1a6' : '#6e6e73';
  const paper = dark ? '#0b0c0e' : '#ffffff', axis = dark ? 'rgba(245,245,247,0.22)' : 'rgba(29,29,31,0.22)';
  const parse = (v) => str(v, '').split(/[,،]/).map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
  const series = [
    { label: str(p.label1, 'Renders'), values: parse(p.values1 === undefined ? '12,26,22,38,44,58' : p.values1), color: hex(p.color1, '#0071e3') },
    { label: str(p.label2, 'Projects'), values: parse(p.values2 === undefined ? '8,14,18,16,28,36' : p.values2), color: hex(p.color2, '#45d6c8') },
  ].filter((s) => s.values.length >= 2);
  const labels = str(p.xLabels, 'Jan,Feb,Mar,Apr,May,Jun').split(/[,،]/).map((s) => s.trim());
  const n = Math.max(2, ...series.map((s) => s.values.length));
  const max = Math.max(1, ...series.flatMap((s) => s.values)) * 1.15;
  const px = (i) => 160 + (i / (n - 1)) * 980;
  const py = (v) => 740 - (v / max) * 500;
  const out = tw(D - 0.5, 0.4, EZ.p2i);
  const showValues = !(p.showValues === false || p.showValues === 'false');
  const fontFamily = '${SANS}';
  const layer = { position: 'absolute', inset: 0, opacity: 1 - out, transform: 'translateY(' + -20 * out + 'px)' };
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, visibility: t >= D - 0.02 ? 'hidden' : 'visible' }}>
      <svg viewBox="0 0 1920 1080" style={layer}>
        <line x1={140} y1={740} x2={1160} y2={740} stroke={axis} strokeWidth={2} opacity={tw(0.2, 0.5, EZ.p2o)} />
        {series.map((s, si) => {
          const t0 = 0.5 + si * 0.35;
          const d = s.values.map((v, i) => (i ? 'L ' : 'M ') + px(i) + ' ' + py(v)).join(' ');
          return (
            <g key={si}>
              <path d={d} pathLength={1} fill="none" stroke={s.color} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1" strokeDashoffset={1 - tw(t0, 1.3, EZ.p2io)} />
              {s.values.map((v, i) => {
                const k = tw(t0 + (i / (s.values.length - 1)) * 1.3 * 0.92, 0.35, EZ.bo(1.2));
                return <circle key={i} cx={px(i)} cy={py(v)} r={9} fill={paper} stroke={s.color} strokeWidth={4} style={{ transformBox: 'fill-box', transformOrigin: 'center', transform: 'scale(' + Math.max(0, k) + ')' }} />;
              })}
            </g>
          );
        })}
      </svg>
      <div style={layer}>
        {showValues ? series.map((s, si) => s.values.map((v, i) => {
          const k = tw(0.5 + si * 0.35 + (i / (s.values.length - 1)) * 1.3 * 0.92 + 0.06, 0.35, EZ.p2o);
          return <div key={si + '-' + i} style={{ position: 'absolute', left: px(i), top: si === 0 ? py(v) - 60 : py(v) + 22, transform: 'translate(-50%,' + mix(8, 0, k) + 'px)', opacity: k, color: ink, fontWeight: 600, fontSize: 30, letterSpacing: '-0.01em', lineHeight: '38px', fontVariantNumeric: 'tabular-nums' }}>{v}</div>;
        })) : null}
        {labels.slice(0, n).map((l, i) => {
          const k = tw(0.25 + i * 0.05, 0.4, EZ.p2o);
          return <div key={'x' + i} style={{ position: 'absolute', left: px(i), top: 764, transform: 'translate(-50%,' + mix(10, 0, k) + 'px)', opacity: k, color: dim, fontWeight: 400, fontSize: 26, whiteSpace: 'nowrap', ...bidi(l) }}>{l}</div>;
        })}
        <div style={{ position: 'absolute', left: 160, top: 830, display: 'flex', gap: 40, opacity: tw(2.3, 0.5, EZ.p2o), direction: isRtl(series.map((s) => s.label).join(' ')) ? 'rtl' : 'ltr' }}>
          {series.map((s, si) => (
            <div key={si} style={{ display: 'flex', alignItems: 'center', gap: 12, color: dim, fontWeight: 500, fontSize: 30 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: s.color }} />
              <span style={bidi(s.label)}>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'mk-progress-stat', hfType: 'block', id: 'hf-mk-progress-stat', category: 'data-visualization', seconds: 7,
    name: 'بطاقة إحصائية بشريط تقدّم — Count-Up Stat Card',
    desc: 'رقم إحصائي كبير يعدّ تصاعدياً مع عنوان، وشريط تقدّم رفيع يمتلئ حتى القيمة من الحد الأقصى، ووصف ختامي.',
    schema: [
      number('value', 'القيمة', 22, -1000000, 1000000, 1),
      number('max', 'الحد الأقصى', 30, 1, 1000000, 1),
      text('suffix', 'لاحقة الرقم', ''),
      text('label', 'العنوان', 'Goals reached'),
      text('caption', 'الوصف', 'Great job, we are getting closer!'),
      select('scheme', 'نظام الألوان', 'dark', SCHEME_OPTIONS),
      number('trackWidth', 'عرض الشريط', 480, 120, 1600, 10),
      number('x', 'الموضع الأفقي', 1300, 0, 1900, 10),
      number('y', 'الموضع الرأسي', 250, 0, 1060, 10),
      bool('centered', 'توسيط في الإطار', false),
    ],
    code: String.raw`const HfMkProgressStat = ({ item }) => {
${PRELUDE}
  const dark = p.scheme !== 'light';
  const ink = dark ? '#f5f5f7' : '#1d1d1f', cap = dark ? '#a1a1a6' : '#6e6e73';
  const track = dark ? 'rgba(245,245,247,0.18)' : 'rgba(29,29,31,0.1)', fill = dark ? '#7d5cff' : '#0071e3';
  const value = num(p.value, 22), max = Math.max(1e-6, num(p.max, 30));
  const suffix = str(p.suffix, ''), label = str(p.label, 'Goals reached'), caption = str(p.caption, 'Great job, we are getting closer!');
  const rtl = isRtl(label + ' ' + caption);
  const enter = tw(0.3, 0.7, EZ.p3o), leave = tw(D - 0.5, 0.4, EZ.p2i);
  const k = tw(0.5, 1.6, EZ.p2o);
  const centered = p.centered === true || p.centered === 'true';
  const pos = centered ? { left: '50%', top: '50%' } : { left: num(p.x, 1300), top: num(p.y, 250) };
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, visibility: t >= D - 0.02 ? 'hidden' : 'visible' }}>
      <div style={{ position: 'absolute', ...pos, direction: rtl ? 'rtl' : 'ltr', textAlign: rtl ? 'right' : 'left', opacity: k01(mix(enter, 0, leave)), transform: (centered ? 'translate(-50%,-50%) ' : '') + 'translateY(' + mix(mix(28, 0, enter), -20, leave) + 'px)' }}>
        <div style={{ fontSize: 190, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: ink, direction: 'ltr', unicodeBidi: 'isolate' }}>{Math.round(value * k) + suffix}</div>
        <div style={{ marginTop: 10, fontSize: 42, fontWeight: 500, letterSpacing: lsp(label, '-0.01em'), color: ink, ...bidi(label) }}>{label}</div>
        <div style={{ position: 'relative', marginTop: 28, height: 6, borderRadius: 3, width: num(p.trackWidth, 480), overflow: 'hidden', background: track }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: fill, transformOrigin: rtl ? 'right center' : 'left center', transform: 'scaleX(' + clamp((value / max) * k, 0, 1) + ')' }} />
        </div>
        <div style={{ marginTop: 22, fontSize: 30, fontWeight: 400, color: cap, ...bidi(caption) }}>{caption}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
