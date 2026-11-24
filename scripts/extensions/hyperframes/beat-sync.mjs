// HyperFrames beat-sync components: beat-accent (impact sting), beat-pulse-background
// (glow pulsing on beats) and beat-timeline (rows entering on beat cues).
//
// Beat times come from props, because templates only receive `item.props`: the
// agent's detect_beats / analyze_music tools report beat times, which go into
// `beats` (seconds from the clip start, comma separated). Without a list, a
// `bpm` grid starting at `offset` is used, so the same template also works for a
// known tempo. Upstream beat-accent fires once; here it re-fires on every beat.
import { AR_PRELUDE, AR_SANS, PRELUDE, bool, color, number, numerals, select, side, template, text } from './runtime.mjs';

// Parses `beats` (Arabic-Indic digits and the Arabic comma accepted), else builds
// a bpm grid from `offset`, else a single hit at `offset`. `chainAt` evaluates
// GSAP-style chained tweens: each beat's segment starts from the value the
// previous segment reached when this beat arrived.
const BEAT_PRELUDE = String.raw`
  const beatList = (raw, bpm, offset) => {
    const list = latinDigits(str(raw, '')).split(/[\s,،;]+/).filter((x) => x !== '').map(Number)
      .filter((x) => Number.isFinite(x)).map((x) => clamp(x, 0, D));
    if (!list.length && bpm > 0) {
      const step = 60 / clamp(bpm, 20, 400);
      for (let x = Math.max(0, offset), n = 0; x < D && n < 2000; x += step, n += 1) list.push(x);
    }
    if (!list.length) list.push(clamp(offset, 0, D));
    return list.sort((a, b) => a - b);
  };
  const lastBeat = (list) => {
    let found = -1;
    for (let i = 0; i < list.length && list[i] <= t; i += 1) found = i;
    return found;
  };
  const chainAt = (list, v0, seg) => {
    let v = v0;
    for (let i = 0; i < list.length && list[i] <= t; i += 1) {
      const next = i + 1 < list.length ? list[i + 1] : Infinity;
      if (t < next) return seg(v, t - list[i]);
      v = seg(v, next - list[i]);
    }
    return v;
  };
`;

const beatProps = (bpm, offset) => [
  text('beats', 'أزمنة الضربات بالثواني (مثلاً 0.5, 1, 1.5) — من كشف الإيقاع', ''),
  number('bpm', 'سرعة الإيقاع BPM (لو مفيش أزمنة؛ 0 = ضربة واحدة)', bpm, 0, 400, 1),
  number('offset', 'أول ضربة (ثانية)', offset, 0, 60, 0.05),
];

export const BEAT_SYNC = [
  template({
    hf: 'beat-accent', hfType: 'component', id: 'hf-beat-accent', category: 'text-effects', seconds: 4,
    name: 'ضربة إيقاع على كلمة — Beat Accent',
    desc: 'كلمة في النص تكبر فجأة مع وميض دائري وراها واهتزازة خفيفة على كل ضربة في المزيكا، وبعدين ترجع تهدى. الضربات من كشف الإيقاع أو من سرعة BPM.',
    schema: [
      text('text', 'الكلمة', 'يلّا!'),
      ...beatProps(0, 0.25),
      number('intensity', 'قوة الضربة', 1, 0.5, 2, 0.1),
      select('flashColor', 'لون الوميض', 'accent', [
        { label: 'لون التمييز', value: 'accent' },
        { label: 'هادئ', value: 'soft' },
        { label: 'ساطع', value: 'bright' },
      ]),
      color('accentColor', 'لون التمييز', '#ff4f8b'),
      color('textColor', 'لون الكلمة', '#f8fafc'),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#0b1120'),
    ],
    code: String.raw`const HfBeatAccent = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${BEAT_PRELUDE}
  const word = str(p.text, 'يلّا!').trim();
  const I = clamp(num(p.intensity, 1), 0.5, 2);
  const bg = hex(p.bgColor, '#0b1120'), fg = hex(p.textColor, '#f8fafc'), acc = hex(p.accentColor, '#ff4f8b');
  const mode = pick(p.flashColor, ['accent', 'soft', 'bright'], 'accent');
  const flash = mode === 'soft' ? mixHex(acc, bg, 0.7) : mode === 'bright' ? mixHex(acc, fg, 0.72) : acc;
  const hits = beatList(p.beats, num(p.bpm, 0), num(p.offset, 0.25));
  const SNAP = 0.12, SETTLE = 0.28, FI = 0.08, FO = 0.28;
  const rest = 1 - 0.06 * I, peak = 1 + 0.18 * I;
  const fPeak = 0.78 + 0.3 * I, fEnd = 1.08 + 0.32 * I, fOp = Math.min(0.96, 0.5 + 0.23 * I);
  const sx = 0.9 * I * cw, sy = 0.34 * I * ch;
  const scale = chainAt(hits, rest, (v, dt) => (dt < SNAP ? mix(v, peak, EZ.xo(dt / SNAP)) : mix(peak, 1, EZ.p3o(k01((dt - SNAP) / SETTLE)))));
  const last = lastBeat(hits);
  const dt = last >= 0 ? t - hits[last] : -1;
  const fScale = dt < 0 ? 0.25 : dt < FI ? mix(0.25, fPeak, EZ.xo(dt / FI)) : mix(fPeak, fEnd, EZ.p3o(k01((dt - FI) / FO)));
  const fOpacity = dt < 0 ? 0 : dt < FI ? mix(0, fOp, EZ.xo(dt / FI)) : mix(fOp, 0, EZ.p3o(k01((dt - FI) / FO)));
  const KEYS = [[0, 0, 0], [0.04, sx, -sy], [0.09, -0.7 * sx, 0.75 * sy], [0.14, 0.3 * sx, -0.35 * sy], [0.26, 0, 0]];
  let shake = [0, 0];
  for (let j = 1; j < KEYS.length && dt >= 0; j += 1) {
    if (dt < KEYS[j][0]) {
      const a = KEYS[j - 1], b = KEYS[j];
      const u = (dt - a[0]) / (b[0] - a[0]);
      const e = j === KEYS.length - 1 ? EZ.p3o(u) : u;
      shake = [mix(a[1], b[1], e), mix(a[2], b[2], e)];
      break;
    }
  }
  const OUT = Math.min(0.4, D / 3);
  const out = tw(D - OUT, OUT, EZ.p2o);
  const rtl = isRtl(word);
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: p.showBg === false ? 'transparent' : bg, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
      <div style={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', opacity: 1 - out, transform: 'translate(' + shake[0] + 'px,' + shake[1] + 'px)' }}>
        <div style={{ position: 'absolute', width: 62 * cw, aspectRatio: '1', borderRadius: '50%', opacity: fOpacity, transform: 'scale(' + fScale + ')', background: 'radial-gradient(circle, ' + alpha(flash, 0.92) + ' 0%, ' + alpha(flash, 0.54) + ' 24%, ' + alpha(flash, 0.16) + ' 48%, transparent 72%)' }}>
          <div style={{ position: 'absolute', inset: '22%', borderRadius: '50%', border: 0.45 * cm + 'px solid ' + alpha(flash, 0.78) }} />
        </div>
        <div style={{ position: 'relative', zIndex: 1, width: 86 * cw, color: fg, fontSize: 20 * cm, fontWeight: 900, lineHeight: rtl ? 1.4 : 0.9, letterSpacing: lsp(word, '-0.055em'), textTransform: caps(word), textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textShadow: '0 0 ' + 2 * cm + 'px ' + alpha(acc, 0.46) + ', 0 ' + 1.2 * ch + 'px ' + 3.8 * ch + 'px ' + alpha(bg, 0.68), transform: 'scale(' + scale + ')', ...bidi(word) }}>{word}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'beat-pulse-background', hfType: 'component', id: 'hf-beat-pulse-background', category: 'title-cards', seconds: 4,
    name: 'خلفية نابضة مع الإيقاع — Beat Pulse Background',
    desc: 'خلفية داكنة فيها توهج ملون بيلمع ويزيد تشبّعه مع كل ضربة في المزيكا وبعدين يهدى، تنفع ورا العناوين والريلز.',
    schema: [
      ...beatProps(120, 0.5),
      select('accent', 'لون التوهج', 'green', [
        { label: 'أخضر', value: 'green' },
        { label: 'أزرق', value: 'blue' },
        { label: 'بنفسجي', value: 'violet' },
      ]),
      select('intensity', 'القوة', 'subtle', [
        { label: 'هادئة', value: 'subtle' },
        { label: 'نادي سهر', value: 'club' },
      ]),
      color('bgColor', 'لون الخلفية', '#070a12'),
    ],
    code: String.raw`const HfBeatPulseBackground = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${BEAT_PRELUDE}
  const ACC = { green: '#34d399', blue: '#38bdf8', violet: '#a78bfa' };
  const acc = ACC[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const bg = hex(p.bgColor, '#070a12');
  const lv = p.intensity === 'club' ? [0.26, 0.72, 1.65] : [0.2, 0.5, 1.3];
  const hits = beatList(p.beats, num(p.bpm, 120), num(p.offset, 0.5));
  const A = 0.08, DEC = 0.36;
  const seg = (base, peak) => (v, dt) => (dt < A ? mix(v, peak, EZ.xo(dt / A)) : mix(peak, base, EZ.p2i(k01((dt - A) / DEC))));
  const op = chainAt(hits, lv[0], seg(lv[0], lv[1]));
  const sat = chainAt(hits, 1, seg(1, lv[2]));
  const layer = { position: 'absolute', inset: 0 };
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden', background: bg }}>
      <div style={{ ...layer, background: 'radial-gradient(ellipse at 50% 42%, ' + mixHex(acc, bg, 0.1) + ' 0%, ' + bg + ' 70%), ' + bg }} />
      <div style={{ ...layer, opacity: op, filter: 'saturate(' + sat + ')', mixBlendMode: 'screen', background: 'radial-gradient(ellipse at 24% 30%, ' + alpha(acc, 0.74) + ' 0%, ' + alpha(acc, 0.28) + ' 34%, transparent 66%), radial-gradient(ellipse at 76% 68%, ' + mixHex(acc, '#a78bfa', 0.6) + ' 0%, ' + alpha(acc, 0.2) + ' 38%, transparent 70%)' }} />
      <div style={{ ...layer, background: 'radial-gradient(ellipse at center, transparent 34%, ' + alpha(bg, 0.58) + ' 100%)' }} />
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'beat-timeline', hfType: 'component', id: 'hf-beat-timeline', category: 'infographics', seconds: 5.5,
    name: 'خطوات على الإيقاع — Beat Timeline',
    desc: 'قائمة من ٢ لـ ٦ خطوات، كل خطوة بتدخل على ضربة في المزيكا برقمها ووقتها، وتفضل ثابتة وبعدين تختفي كلها مع بعض. الاتجاه بيتعكس تلقائي للعربي.',
    schema: [
      text('labels', 'الخطوات (مفصولة بفاصلة)', 'الفكرة، التصوير، المونتاج، النشر'),
      number('beatCount', 'عدد الخطوات', 4, 2, 6, 1),
      ...beatProps(100, 0),
      text('cueLabel', 'كلمة قبل رقم الضربة', 'ضربة'),
      side(),
      numerals(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#070b14'),
      color('surfaceColor', 'لون الصفوف', '#111a2b'),
      color('accentColor', 'لون الرقم', '#7dd3fc'),
      color('textColor', 'لون النص', '#f7f9fc'),
    ],
    code: String.raw`const HfBeatTimeline = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${BEAT_PRELUDE}
  const n = Math.round(clamp(num(p.beatCount, 4), 2, 6));
  const given = str(p.labels, 'الفكرة، التصوير، المونتاج، النشر').split(/[,،]/).map((s) => s.trim());
  const cue = str(p.cueLabel, 'ضربة').trim();
  const labels = Array.from({ length: n }, (_, i) => given[i] || (isRtl(cue + given.join('')) ? 'خطوة ' + (i + 1) : 'Beat ' + (i + 1)));
  const R = sideRight(p.side, labels.join(' '));
  const bpm = num(p.bpm, 100);
  const raw = beatList(p.beats, bpm, num(p.offset, 0));
  const step = 60 / clamp(bpm > 0 ? bpm : 100, 20, 400);
  const cues = Array.from({ length: n }, (_, i) => (i < raw.length ? raw[i] : (raw.length ? raw[raw.length - 1] : 0) + step * (i - raw.length + 1)));
  const OUT = D <= 0.4 ? D / 2 : 0.4;
  const span = cues[n - 1] + 0.4;
  const sc = span > D - OUT ? (D - OUT) / span : 1;
  const ROW_IN = 0.4 * sc;
  const OUT_START = Math.max(cues[n - 1] * sc + ROW_IN, D - OUT);
  const out = tw(OUT_START, OUT, EZ.p2i);
  const fg = hex(p.textColor, '#f7f9fc'), surface = hex(p.surfaceColor, '#111a2b'), bg = hex(p.bgColor, '#070b14');
  const brand = hex(p.accentColor, '#7dd3fc'), muted = mixHex(fg, surface, 0.58);
  const pad2 = (i) => (i < 9 ? '0' : '') + (i + 1);
  const unit = isRtl(cue) ? ' ث' : 's';
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, color: fg, background: p.showBg === false ? 'transparent' : bg, display: 'grid', placeItems: 'center' }}>
      <div data-hf-side={R ? 'right' : 'left'} style={{ width: 84 * cw, display: 'flex', flexDirection: 'column', gap: 1.4 * ch, direction: R ? 'rtl' : 'ltr' }}>
        {labels.map((label, i) => {
          const k = tw(cues[i] * sc, ROW_IN, EZ.p2o);
          const sub = cue + ' ' + digits(pad2(i)) + '  ·  ' + digits((cues[i] * sc).toFixed(2)) + unit;
          return (
            <div key={i} style={{ minHeight: 10 * ch, display: 'grid', gridTemplateColumns: 6 * cw + 'px 1fr', alignItems: 'center', columnGap: 2.6 * cw, padding: 1.4 * ch + 'px ' + 2.4 * cw + 'px', border: 0.12 * cw + 'px solid ' + alpha(muted, 0.22), borderRadius: 18, background: surface, boxShadow: '0 ' + 1.2 * ch + 'px ' + 4 * ch + 'px ' + alpha(bg, 0.52), opacity: k * (1 - out), transform: 'translateY(' + mix(2 * ch, 0, k) + 'px) scale(' + mix(0.98, 1, k) + ')' }}>
              <div style={{ width: 6 * cw, height: 6 * cw, borderRadius: '50%', display: 'grid', placeItems: 'center', background: brand, color: bg, fontSize: 1.8 * cw, fontWeight: 750, lineHeight: 1, direction: 'ltr', unicodeBidi: 'isolate' }}>{digits(pad2(i))}</div>
              <div style={{ minWidth: 0, textAlign: R ? 'right' : 'left' }}>
                <div style={{ fontSize: Math.min(4.4 * cw, 5.2 * ch), fontWeight: 700, lineHeight: isRtl(label) ? 1.4 : 1.04, letterSpacing: lsp(label, -0.08 * cw), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...bidi(label) }}>{label}</div>
                <div style={{ marginTop: 0.7 * ch, color: muted, fontSize: Math.min(1.8 * cw, 2.2 * ch), fontWeight: 550, lineHeight: 1.3, letterSpacing: lsp(sub, 0.04 * cw), whiteSpace: 'pre', ...bidi(sub) }}>{sub}</div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
