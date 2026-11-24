// HyperFrames HUD / frame overlay and ambient background components:
// telemetry-hud (corner brackets + ticking mono readouts) and aurora-drift
// (three blurred accent fields in an exact loop).
import { PRELUDE, bool, color, exit, number, select, template, text } from './runtime.mjs';

export const HUD_BACKGROUNDS = [
  template({
    hf: 'telemetry-hud', hfType: 'component', id: 'hf-telemetry-hud', category: 'talking-head-overlays', seconds: 4.5,
    name: 'واجهة قياسات تقنية — Telemetry HUD',
    desc: 'إطار HUD هادئ: أقواس زوايا تُرسم، وقراءات بخط أحادي المسافة (اسم:قيمة) تتبدل أرقامها حتى تثبت، مع إبراز قراءة واحدة بلون التمييز.',
    schema: [
      text('readouts', 'القراءات (اسم:قيمة مفصولة بفواصل)', 'fps:59.94,latency:11.8 ms,gpu:38%,heap:1.2 GB'),
      number('emphasize', 'رقم القراءة المبرزة (-1 بدون)', 0, -1, 7, 1),
      text('cues', 'توقيتات تثبيت القيم بالثواني (اختياري)', ''),
      select('accent', 'لون التمييز', 'green', [
        { label: 'أخضر', value: 'green' },
        { label: 'أزرق', value: 'blue' },
        { label: 'بنفسجي', value: 'violet' },
      ]),
      exit(),
      bool('showSubject', 'إظهار بطاقة العنصر الوهمية', true),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#07111f'),
    ],
    code: String.raw`const HfTelemetryHud = ({ item }) => {
${PRELUDE}
  const A = { green: '#22c55e', blue: '#38bdf8', violet: '#c5a3ff' }[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const rows = str(p.readouts, 'fps:59.94,latency:11.8 ms,gpu:38%,heap:1.2 GB').split(/[,،]/).map((s) => {
    const at = s.indexOf(':');
    return at < 0 ? null : { label: s.slice(0, at).trim(), value: s.slice(at + 1).trim() };
  }).filter((r) => r && r.label).slice(0, 8);
  const em = Math.min(Math.round(num(p.emphasize, 0)), rows.length - 1);
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const OUT = Math.min(exitMode === 'none' ? 0 : 0.45, D * 0.2), OUT_START = D - OUT;
  const lastCueMax = Math.max(0.45, OUT_START - 0.75);
  const cues = str(p.cues, '').split(',').map((v) => v.trim()).filter(Boolean).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
  let s = 0x2c9277b5;
  const rnd = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
  const pickFrom = (set) => set[Math.floor(rnd() * set.length)];
  const DIG = '0123456789', UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', LO = 'abcdefghijklmnopqrstuvwxyz';
  const tables = rows.map((r, i) => {
    const cue = clamp(cues[i] !== undefined ? cues[i] : 1 + i * 0.28, 0.45, lastCueMax);
    const chars = Array.from(r.value);
    const table = [{ at: 0, text: '--' }];
    for (let step = 1; step <= 8; step += 1) {
      const resolved = step === 8 ? chars.length : Math.floor((chars.length * step) / 8);
      const txt = chars.map((c, j) => (j < resolved ? c : /[0-9]/.test(c) ? pickFrom(DIG) : /[A-Z]/.test(c) ? pickFrom(UP) : /[a-z]/.test(c) ? pickFrom(LO) : c)).join('');
      table.push({ at: cue + (0.5 * step) / 8, text: txt });
    }
    return table;
  });
  const valueAt = (table) => table.filter((row) => row.at <= t + 0.001).pop().text;
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const fontFamily = 'Space Mono, Cairo, ui-monospace, monospace, Segoe UI, Arial';
  const corners = [{ top: 1, left: 1 }, { top: 1, right: 1 }, { bottom: 1, left: 1 }, { bottom: 1, right: 1 }];
  const flips = ['none', 'scaleX(-1)', 'scaleY(-1)', 'scale(-1,-1)'];
  const place = (c, v, h) => Object.fromEntries(Object.keys(c).map((k) => [k, k === 'top' || k === 'bottom' ? v : h]));
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, color: '#f8fafc', background: p.showBg === false ? 'transparent' : hex(p.bgColor, '#07111f') }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', opacity: tw(0, 0.45, EZ.p2o) * (1 - out), transform: 'translateY(' + (exitMode === 'up' ? -5 * ch * out : 0) + 'px)' }}>
        {p.showSubject === false ? null : (
          <div style={{ width: 56 * cw, height: 58 * ch, borderRadius: 2.4 * cm, overflow: 'hidden', border: 0.16 * cm + 'px solid #334155', boxSizing: 'border-box', background: hexMix('#172033', hex(p.bgColor, '#07111f'), 0.9), display: 'grid', placeItems: 'center' }}>
            <div style={{ width: '72%' }}>
              <div style={{ width: '38%', height: 4.6 * ch, marginBottom: 4 * ch, borderRadius: 1.2 * ch, background: '#94a3b8', opacity: 0.55 }} />
              {[88, 64, 42].map((w) => <div key={w} style={{ width: w + '%', height: 2.4 * ch, marginBottom: 2.6 * ch, borderRadius: 1.2 * ch, background: '#94a3b8', opacity: 0.38 }} />)}
            </div>
          </div>
        )}
        {corners.map((c, i) => (
          <svg key={'b' + i} viewBox="0 0 48 48" style={{ position: 'absolute', width: 8 * cm, height: 8 * cm, ...place(c, 2.4 * cm, 2.4 * cm), transform: flips[i] }}>
            <path d="M 46 3 L 12 3 Q 3 3 3 12 L 3 46" pathLength={1} fill="none" stroke="rgba(248,250,252,0.62)" strokeWidth={3} strokeDasharray="1 1" strokeDashoffset={1 - tw(0.12 + i * 0.08, 0.5, EZ.p2io)} />
          </svg>
        ))}
        {corners.map((c, ci) => (
          <div key={'g' + ci} style={{ position: 'absolute', ...place(c, 3.4 * cm, 12 * cm), display: 'flex', flexDirection: 'column', gap: 0.9 * cm, alignItems: c.right ? 'flex-end' : 'flex-start' }}>
            {rows.map((r, i) => (i % 4 !== ci ? null : (
              <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 1.1 * cm, fontSize: 2.3 * cm, lineHeight: 1.35, whiteSpace: 'nowrap', opacity: tw(0.45 + i * 0.07, 0.35, EZ.p1o), ...bidi(r.label) }}>
                <span style={{ color: i === em ? A : '#94a3b8', fontWeight: 500, letterSpacing: lsp(r.label, '0.12em'), textTransform: caps(r.label) }}>{r.label}</span>
                <span style={{ color: i === em ? A : '#f8fafc', fontWeight: i === em ? 600 : 500, fontVariantNumeric: 'tabular-nums', ...bidi(r.value) }}>{valueAt(tables[i])}</span>
              </div>
            )))}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'aurora-drift', hfType: 'component', id: 'hf-aurora-drift', category: 'title-cards', seconds: 4,
    name: 'خلفية شفق متموجة — Aurora Drift',
    desc: 'خلفية محيطية: ثلاث هالات ضوئية ضبابية مشتقة من لون التمييز تنجرف في حلقة دقيقة فوق قاعدة داكنة مع تعتيم خفيف للأطراف.',
    schema: [
      select('accent', 'لون الشفق', 'green', [
        { label: 'أخضر', value: 'green' },
        { label: 'أزرق', value: 'blue' },
        { label: 'بنفسجي', value: 'violet' },
      ]),
      select('mood', 'المزاج', 'deep', [
        { label: 'عميق', value: 'deep' },
        { label: 'ساطع', value: 'bright' },
      ]),
    ],
    code: String.raw`const HfAuroraDrift = ({ item }) => {
${PRELUDE}
  const c = { green: '#34d399', blue: '#38bdf8', violet: '#a78bfa' }[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const bright = p.mood === 'bright';
  const base = bright ? '#111827' : '#050711';
  const strength = bright ? 0.56 : 0.42, vignette = bright ? 0.46 : 0.62;
  const phase = 2 * Math.PI * ((t / D) % 1);
  const blobs = [
    { box: { width: 76 * cw, height: 72 * ch, left: -18 * cw, top: -22 * ch }, op: 1, off: 0, ax: 4.6, ay: 3.2, g: hexMix(c, '#ffffff', 0.88) + ' 0%, ' + alpha(c, 0.42) + ' 48%, transparent 76%' },
    { box: { width: 84 * cw, height: 78 * ch, right: -28 * cw, top: -2 * ch }, op: 0.82, off: (2 * Math.PI) / 3, ax: 4.1, ay: 3.8, g: hexMix(c, '#38bdf8', 0.72) + ' 0%, ' + alpha(c, 0.36) + ' 52%, transparent 78%' },
    { box: { width: 72 * cw, height: 74 * ch, left: 18 * cw, bottom: -34 * ch }, op: 0.68, off: (4 * Math.PI) / 3, ax: 3.6, ay: 3, g: hexMix(c, '#a78bfa', 0.72) + ' 0%, ' + alpha(c, 0.32) + ' 50%, transparent 76%' },
  ];
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: 'radial-gradient(ellipse at 50% 42%, ' + hexMix(c, base, 0.08) + ' 0%, ' + base + ' 68%), ' + base }}>
      {blobs.map((b, i) => (
        <div key={i} style={{ position: 'absolute', ...b.box, borderRadius: '50%', background: 'radial-gradient(ellipse at center, ' + b.g + ')', filter: 'blur(' + 12 * cm + 'px) saturate(0.84) opacity(' + b.op + ')', mixBlendMode: 'screen', opacity: strength, transform: 'translate(' + Math.sin(phase + b.off) * b.ax * cw + 'px,' + Math.cos(phase + b.off) * b.ay * ch + 'px)' }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,' + vignette + ') 100%)' }} />
    </AbsoluteFill>
  );
};`,
  }),
];
