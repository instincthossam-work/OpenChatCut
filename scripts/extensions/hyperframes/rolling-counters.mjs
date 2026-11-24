// HyperFrames rolling counters: number-wheel (per-digit strips rolling up to the
// value), slot-machine-roll (one reel per character) and mk-usage-arc (hairline
// gauge + synced percentage). Digits always run left-to-right (also in Arabic-Indic
// form, `numerals: 'arabic'`); Arabic words in a reel roll as whole words.
import { AR_MONO, AR_PRELUDE, AR_SANS, PRELUDE, bool, color, exit, number, numerals, select, template, text } from './runtime.mjs';

// Upstream exit modes ('none' | 'fade' | 'up'), anchored to the clip end.
const EXIT_CODE = String.raw`
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const out = exitMode === 'none' ? 0 : tw(D - Math.min(0.45, D / 4), Math.min(0.45, D / 4), EZ.p2i);
  const exitY = exitMode === 'up' ? -3 * ch * out : 0;
`;

export const ROLLING_COUNTERS = [
  template({
    hf: 'number-wheel', hfType: 'component', id: 'hf-number-wheel', category: 'infographics', seconds: 5,
    name: 'عدّاد بعجلات الأرقام — Number Wheel',
    desc: 'كل رقم في العدد ليه عجلة بتلف من الصفر لحد قيمته بتتابع خفيف، مع عنوان فوقه. ينفع للمشتركين والأسعار والنتائج، وبيدعم الأرقام العربية.',
    schema: [
      text('value', 'القيمة', '30,222'),
      text('label', 'العنوان', 'عدد المشتركين'),
      select('spin', 'عدد اللفات', 'single', [
        { label: 'لفة واحدة', value: 'single' },
        { label: 'لفتين', value: 'double' },
        { label: 'تلات لفات', value: 'triple' },
      ]),
      select('spacing', 'المسافة بين الأرقام', 'standard', [
        { label: 'ضيقة', value: 'tight' },
        { label: 'عادية', value: 'standard' },
        { label: 'واسعة', value: 'wide' },
      ]),
      numerals(),
      color('textColor', 'لون الأرقام', '#ecfff8'),
      color('labelColor', 'لون العنوان', '#68d8b5'),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#071b16'),
      exit(),
    ],
    code: String.raw`const HfNumberWheel = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${EXIT_CODE}
  const value = latinDigits(str(p.value, '30,222').trim()) || '0';
  const label = str(p.label, 'عدد المشتركين').trim();
  const cycles = { single: 0, double: 1, triple: 2 }[pick(p.spin, ['single', 'double', 'triple'], 'single')];
  const gap = { tight: '0em', standard: '0.02em', wide: '0.14em' }[pick(p.spacing, ['tight', 'standard', 'wide'], 'standard')];
  const chars = Array.from(value);
  const size = Math.min(25 * cw, 44 * ch, (150 * cw) / Math.max(1, chars.length * 0.62));
  const lab = tw(0.2, 0.5, EZ.p3o);
  let col = -1;
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: p.showBg === false ? 'transparent' : hex(p.bgColor, '#071b16'), display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: 1 - out, transform: 'translateY(' + exitY + 'px)' }}>
        {label ? <div style={{ color: hex(p.labelColor, '#68d8b5'), fontSize: 5.5 * cw, fontWeight: 800, lineHeight: 1.3, letterSpacing: lsp(label, '0.1em'), textTransform: caps(label), whiteSpace: 'nowrap', opacity: lab, transform: 'translateY(' + mix(4.7 * ch, 0, lab) + 'px)', ...bidi(label) }}>{label}</div> : null}
        <div style={{ marginTop: label ? 6 * ch : 0, display: 'inline-flex', alignItems: 'baseline', gap, direction: 'ltr', unicodeBidi: 'isolate', color: hex(p.textColor, '#ecfff8'), fontSize: size, fontWeight: 900, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
          {chars.map((c, i) => {
            if (!/[0-9]/.test(c)) return <span key={i}>{arabicDigits ? ({ ',': '٬', '.': '٫', '%': '٪' })[c] || c : c}</span>;
            col += 1;
            const stops = cycles * 10 + Number(c);
            const k = tw(0.65 + 0.06 * col, 1.2, EZ.p3o);
            return (
              <span key={i} style={{ display: 'inline-block', height: '1em', overflow: 'hidden' }}>
                <span style={{ display: 'grid', transform: 'translateY(' + -stops * k + 'em)' }}>
                  {Array.from({ length: stops + 1 }, (_, s) => <span key={s} style={{ height: '1em', lineHeight: '1em' }}>{digits(s % 10)}</span>)}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'slot-machine-roll', hfType: 'component', id: 'hf-slot-machine-roll', category: 'infographics', seconds: 5,
    name: 'بكرات ماكينة الحظ — Slot Machine Roll',
    desc: 'بكرات رأسية بتلف صف واحد بتتابع لحد ما تكشف النتيجة، جوه كارت أبيض بعنوان صغير. الأرقام والحروف اللاتينية بكرة لكل حرف، والكلام العربي بكرة لكل كلمة.',
    schema: [
      text('result', 'النتيجة', '777'),
      text('label', 'العنوان', 'الرقم الكسبان'),
      select('direction', 'اتجاه اللف', 'up', [
        { label: 'لفوق', value: 'up' },
        { label: 'لتحت', value: 'down' },
      ]),
      select('size', 'الحجم', 'standard', [
        { label: 'صغير', value: 'small' },
        { label: 'عادي', value: 'standard' },
        { label: 'كبير', value: 'large' },
      ]),
      select('tone', 'لون البكرات', 'ink', [
        { label: 'داكن', value: 'ink' },
        { label: 'فاتح', value: 'paper' },
        { label: 'لون التمييز', value: 'accent' },
      ]),
      numerals(),
      bool('showCard', 'إظهار الكارت', true),
      exit(),
    ],
    code: String.raw`const HfSlotMachineRoll = ({ item }) => {
${PRELUDE}${AR_PRELUDE}${EXIT_CODE}
  const raw = str(p.result, '777').trim() || '777';
  const label = str(p.label, 'الرقم الكسبان').trim();
  const rtl = RTL_RE.test(raw);
  const tokens = rtl ? raw.split(/\s+/).filter(Boolean) : Array.from(raw.replace(/\s+/g, ''));
  const dir = p.direction === 'down' ? -1 : 1;
  const row = { small: 6.6, standard: 12.7, large: 17.8 }[pick(p.size, ['small', 'standard', 'large'], 'standard')] * ch;
  const tone = { ink: '#18181b', paper: '#fafafa', accent: '#34d399' }[pick(p.tone, ['ink', 'paper', 'accent'], 'ink')];
  const card = p.showCard !== false;
  const roll = Easing.inOut(Easing.poly(4));
  const zero = digits('0');
  const fontFamily = '${AR_SANS}';
  const monoFontFamily = '${AR_MONO}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4.4 * ch, padding: card ? 7 * ch + 'px ' + 5.4 * cw + 'px' : 0, background: card ? '#ffffff' : 'transparent', border: card ? '2px solid #e4e4e7' : 'none', borderRadius: 2.4 * ch, boxShadow: card ? '0 ' + 4 * ch + 'px ' + 12 * ch + 'px rgba(0,0,0,0.1)' : 'none', opacity: 1 - out, transform: 'translateY(' + exitY + 'px)' }}>
        {label ? <div style={{ fontSize: 2.4 * ch, fontWeight: 600, lineHeight: 1.3, color: '#71717a', letterSpacing: lsp(label, '0.08em'), textTransform: caps(label), whiteSpace: 'nowrap', ...bidi(label) }}>{label}</div> : null}
        <div style={{ display: 'inline-flex', gap: row * 0.08, height: row, overflow: 'hidden', color: tone, fontFamily: monoFontFamily, fontSize: row * (rtl ? 0.72 : 1), fontWeight: 900, lineHeight: row + 'px', fontVariantNumeric: 'tabular-nums', letterSpacing: lsp(raw, '-0.04em'), direction: rtl ? 'rtl' : 'ltr', unicodeBidi: 'plaintext' }}>
          {tokens.map((tok, j) => {
            const k = roll(k01((t - 0.5 - 0.06 * j) / 0.52));
            const y = dir === 1 ? -row * k : -row + row * k;
            const shown = rtl ? tok : digits(tok);
            const lines = dir === 1 ? [zero, shown] : [shown, zero];
            return (
              <span key={j} style={{ display: 'block', height: row, overflow: 'hidden', textAlign: 'center' }}>
                <span style={{ display: 'block', transform: 'translateY(' + y + 'px)' }}>
                  {lines.map((line, l) => <span key={l} style={{ display: 'block', height: row, whiteSpace: 'nowrap', ...(rtl ? bidi(line) : {}) }}>{line}</span>)}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'mk-usage-arc', hfType: 'component', id: 'hf-mk-usage-arc', category: 'data-visualization', seconds: 4,
    name: 'مؤشر دائري رفيع — Usage Arc',
    desc: 'مؤشر دائري بخط رفيع بيترسم من فوق مع اتجاه الساعة، والنسبة في النص بتعدّ معاه في نفس اللحظة، وبعدين يطلع لفوق ويختفي.',
    schema: [
      number('value', 'النسبة %', 76, 0, 100, 1),
      text('label', 'العنوان', 'نسبة الاستخدام'),
      number('size', 'الحجم %', 100, 50, 300, 5),
      numerals(),
      color('arcColor', 'لون المؤشر', '#0071e3'),
      color('inkColor', 'لون النص والمسار', '#1d1d1f'),
    ],
    code: String.raw`const HfMkUsageArc = ({ item }) => {
${PRELUDE}${AR_PRELUDE}
  const value = clamp(num(p.value, 76), 0, 100) / 100;
  const label = str(p.label, 'نسبة الاستخدام').trim();
  const ink = hex(p.inkColor, '#1d1d1f');
  const box = 20.37 * ch * clamp(num(p.size, 100), 50, 300) / 100;
  const u = box / 220;
  const sc = D < 4 ? D / 4 : 1;
  const OUT_AT = D - 0.6 * sc;
  const enter = tw(0.4 * sc, 0.6 * sc, EZ.p3o);
  const fill = tw(0.55 * sc, 1.1 * sc, EZ.p2io);
  const leave = tw(OUT_AT, 0.35 * sc, EZ.p2i);
  const C = 2 * Math.PI * 92;
  const shown = digits(Math.round(value * fill * 100) + '%');
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center' }}>
      <div style={{ position: 'relative', width: box, height: box, opacity: enter * (1 - leave), transform: 'translateY(' + (mix(16, 0, enter) - 12 * leave) * u + 'px)', visibility: t >= D - 0.02 * sc ? 'hidden' : 'visible' }}>
        <svg viewBox="0 0 220 220" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <circle cx={110} cy={110} r={92} fill="none" stroke={alpha(ink, 0.1)} strokeWidth={3} />
          <circle cx={110} cy={110} r={92} fill="none" stroke={hex(p.arcColor, '#0071e3')} strokeWidth={3} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - value * fill)} transform="rotate(-90 110 110)" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 * u, color: ink }}>
          <div style={{ fontSize: 46 * u, fontWeight: 600, lineHeight: 1.1, letterSpacing: lsp(shown, '-0.02em'), fontVariantNumeric: 'tabular-nums', direction: 'ltr', unicodeBidi: 'isolate' }}>{shown}</div>
          {label ? <div style={{ fontSize: 20 * u, fontWeight: 500, lineHeight: 1.3, whiteSpace: 'nowrap', ...bidi(label) }}>{label}</div> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
